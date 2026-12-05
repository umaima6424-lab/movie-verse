const apiKey = '27777efd5bd86a364c81727feb099dea';
const baseUrl = 'https://api.themoviedb.org/3';
const imgUrl = 'https://image.tmdb.org/t/p/w500';

const genreIds = {
    action: 28,
    drama: 18,
    scifi: 878,
    comedy: 35
};

const genreNames = {
    28: 'Action', 12: 'Adventure', 16: 'Animation', 35: 'Comedy', 80: 'Crime',
    99: 'Documentary', 18: 'Drama', 10751: 'Family', 14: 'Fantasy', 36: 'History',
    27: 'Horror', 10402: 'Music', 9648: 'Mystery', 10749: 'Romance', 878: 'Sci-Fi',
    10770: 'TV Movie', 53: 'Thriller', 10752: 'War', 37: 'Western'
};

const grid = document.querySelector('[data-js="movie-grid"]');
const featured = document.getElementById('featured-movies');
const searchInput = document.querySelector('[data-js="movie-search"]');
const filters = document.getElementById('genre-filters');
const statusText = document.getElementById('movie-status');

const state = {
    genre: 'all',
    query: '',
    page: 0,
    totalPages: 1,
    token: 0
};

let moreWrap = null;
let moreButton = null;
let searchTimer;
let modal = null;

async function api(path, params = {}) {
    const url = new URL(baseUrl + path);
    url.searchParams.set('api_key', apiKey);
    url.searchParams.set('language', 'en-US');
    Object.entries(params).forEach(([key, value]) => url.searchParams.set(key, value));

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);

    try {
        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) {
            const error = new Error('Request failed');
            error.status = response.status;
            throw error;
        }
        return await response.json();
    } finally {
        clearTimeout(timer);
    }
}

const revealObserver = 'IntersectionObserver' in window
    ? new IntersectionObserver(entries => {
        entries.forEach(entry => {
            if (!entry.isIntersecting) return;
            const el = entry.target;
            revealObserver.unobserve(el);
            el.classList.add('visible');

            const finish = () => {
                el.classList.remove('reveal', 'visible');
                el.style.transitionDelay = '';
            };

            el.addEventListener('transitionend', event => {
                if (event.target === el) finish();
            });
            setTimeout(finish, 1300);
        });
    }, { threshold: 0.12 })
    : null;

function reveal(el, index = 0, skipVisible = false) {
    if (!revealObserver) return;
    if (skipVisible && el.getBoundingClientRect().top < window.innerHeight * 0.9) return;
    el.classList.add('reveal');
    el.style.transitionDelay = (index % 4) * 80 + 'ms';
    revealObserver.observe(el);
}

function setStatus(message) {
    if (statusText) statusText.textContent = message;
}

function showSkeletons(count) {
    const fragment = document.createDocumentFragment();
    for (let i = 0; i < count; i++) {
        const card = document.createElement('article');
        card.className = 'movie-card skeleton';
        card.setAttribute('aria-hidden', 'true');
        card.innerHTML = '<div class="poster"></div><div class="movie-info"><span class="sk-line"></span><span class="sk-line short"></span></div>';
        fragment.appendChild(card);
    }
    grid.appendChild(fragment);
}

function clearSkeletons() {
    grid.querySelectorAll('.skeleton').forEach(card => card.remove());
}

function showFallback(poster, title) {
    poster.classList.add('no-poster');
    if (poster.querySelector('.poster-title')) return;
    const label = document.createElement('span');
    label.className = 'poster-title';
    label.textContent = title;
    poster.appendChild(label);
}

function movieGenres(movie, limit) {
    return (movie.genre_ids || []).map(id => genreNames[id]).filter(Boolean).slice(0, limit);
}

function formatDate(value) {
    if (!value) return '';
    const date = new Date(value);
    if (isNaN(date)) return '';
    return date.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
}

function createCard(movie) {
    const card = document.createElement('article');
    card.className = 'movie-card';
    card.dataset.movieCard = '';
    card.tabIndex = 0;
    card.setAttribute('role', 'button');
    card.setAttribute('aria-label', 'View details for ' + movie.title);

    const poster = document.createElement('div');
    poster.className = 'poster';

    if (movie.poster_path) {
        const img = new Image();
        img.src = imgUrl + movie.poster_path;
        img.alt = movie.title + ' poster';
        img.loading = 'lazy';
        img.addEventListener('error', () => {
            img.remove();
            showFallback(poster, movie.title);
        });
        poster.appendChild(img);
    } else {
        showFallback(poster, movie.title);
    }

    if (movie.vote_average > 0) {
        const badge = document.createElement('span');
        badge.className = 'rating';
        badge.textContent = '★ ' + movie.vote_average.toFixed(1);
        poster.appendChild(badge);
    }

    const info = document.createElement('div');
    info.className = 'movie-info';

    const title = document.createElement('h3');
    title.textContent = movie.title;

    const meta = document.createElement('p');
    meta.className = 'h';
    const year = movie.release_date ? movie.release_date.slice(0, 4) : '';
    meta.textContent = [year, movieGenres(movie, 1)[0]].filter(Boolean).join(' · ') || 'Details coming soon';

    info.append(title, meta);
    card.append(poster, info);

    card.addEventListener('click', () => openModal(movie));
    card.addEventListener('keydown', event => {
        if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            openModal(movie);
        }
    });

    return card;
}

function showMovies(movies) {
    const fragment = document.createDocumentFragment();
    const cards = movies.map(movie => {
        const card = createCard(movie);
        fragment.appendChild(card);
        return card;
    });
    grid.appendChild(fragment);
    cards.forEach((card, index) => reveal(card, index));
}

function getModal() {
    if (modal) return modal;

    modal = document.createElement('dialog');
    modal.className = 'movie-modal';
    modal.setAttribute('aria-labelledby', 'modal-title');
    modal.innerHTML =
        '<button class="modal-close" type="button" aria-label="Close details">×</button>' +
        '<div class="modal-inner">' +
            '<div class="modal-poster"></div>' +
            '<div class="modal-body">' +
                '<h2 id="modal-title"></h2>' +
                '<p class="modal-meta"></p>' +
                '<p class="modal-overview"></p>' +
            '</div>' +
        '</div>';
    document.body.appendChild(modal);

    modal.querySelector('.modal-close').addEventListener('click', () => modal.close());
    modal.addEventListener('click', event => {
        if (event.target === modal) modal.close();
    });
    modal.addEventListener('close', () => {
        document.body.style.overflow = '';
    });

    return modal;
}

function openModal(movie) {
    const dialog = getModal();
    const poster = dialog.querySelector('.modal-poster');
    poster.innerHTML = '';
    poster.classList.remove('no-poster');

    if (movie.poster_path) {
        const img = new Image();
        img.src = imgUrl + movie.poster_path;
        img.alt = movie.title + ' poster';
        img.addEventListener('error', () => {
            img.remove();
            showFallback(poster, movie.title);
        });
        poster.appendChild(img);
    } else {
        showFallback(poster, movie.title);
    }

    const details = [
        formatDate(movie.release_date),
        movieGenres(movie, 3).join(', '),
        movie.vote_average > 0 ? '★ ' + movie.vote_average.toFixed(1) : ''
    ].filter(Boolean);

    dialog.querySelector('#modal-title').textContent = movie.title;
    dialog.querySelector('.modal-meta').textContent = details.join(' · ');
    dialog.querySelector('.modal-overview').textContent = movie.overview || 'No overview is available for this movie yet.';

    document.body.style.overflow = 'hidden';
    if (!dialog.open) dialog.showModal();
}

function fetchMovies(page) {
    if (state.query) {
        return api('/search/movie', { query: state.query, page, include_adult: false });
    }
    if (state.genre !== 'all') {
        return api('/discover/movie', {
            with_genres: genreIds[state.genre],
            sort_by: 'popularity.desc',
            include_adult: false,
            page
        });
    }
    return api('/movie/popular', { page });
}

function filterByGenre(list) {
    if (!state.query || state.genre === 'all') return list;
    return list.filter(movie => (movie.genre_ids || []).includes(genreIds[state.genre]));
}

async function getPage(startPage) {
    let page = startPage;
    let data = await fetchMovies(page);
    let movies = filterByGenre(data.results);
    let extra = 0;

    while (movies.length === 0 && page < data.total_pages && extra < 4) {
        page++;
        extra++;
        data = await fetchMovies(page);
        movies = filterByGenre(data.results);
    }

    return { movies, page, totalPages: Math.min(data.total_pages, 500) };
}

function ensureMoreButton() {
    if (moreWrap) return;
    moreWrap = document.createElement('div');
    moreWrap.className = 'more-wrap';
    moreWrap.hidden = true;

    moreButton = document.createElement('button');
    moreButton.type = 'button';
    moreButton.className = 'btn more-btn';
    moreButton.textContent = 'Load more';
    moreButton.addEventListener('click', () => loadMovies(false));

    moreWrap.appendChild(moreButton);
    grid.after(moreWrap);
}

function updateMoreButton() {
    ensureMoreButton();
    moreWrap.hidden = state.page >= state.totalPages;
    moreButton.disabled = false;
    moreButton.textContent = 'Load more';
}

function emptyMessage() {
    if (state.query) return 'No movies found for "' + state.query + '". Try another title.';
    return 'No movies found in this category.';
}

async function loadMovies(reset = true) {
    const token = ++state.token;
    ensureMoreButton();
    grid.setAttribute('aria-busy', 'true');

    if (reset) {
        state.page = 0;
        state.totalPages = 1;
        grid.innerHTML = '';
        moreWrap.hidden = true;
        setStatus('');
        showSkeletons(8);
    } else {
        moreButton.disabled = true;
        moreButton.textContent = 'Loading...';
        setStatus('');
        showSkeletons(4);
    }

    try {
        const result = await getPage(state.page + 1);
        if (token !== state.token) return;

        clearSkeletons();
        state.page = result.page;
        state.totalPages = result.totalPages;

        if (result.movies.length === 0 && reset) {
            setStatus(emptyMessage());
        } else {
            showMovies(result.movies);
        }
    } catch (error) {
        if (token !== state.token) return;
        clearSkeletons();
        setStatus(error.status === 401
            ? 'Invalid API key. Please check your TMDB key in script.js.'
            : 'Could not load movies. Check your internet connection and try again.');
    } finally {
        if (token === state.token) {
            grid.setAttribute('aria-busy', 'false');
            updateMoreButton();
        }
    }
}

function setActiveFilter(active) {
    filters.querySelectorAll('button').forEach(button => {
        const on = button === active;
        button.classList.toggle('filter-btn-active', on);
        button.classList.toggle('filter-btn', !on);
        button.setAttribute('aria-pressed', String(on));
    });
}

function applySearch() {
    const query = searchInput.value.trim();
    if (query === state.query) return;
    state.query = query;
    loadMovies(true);
}

function initMovies() {
    setActiveFilter(filters.querySelector('[data-genre="all"]'));

    filters.addEventListener('click', event => {
        const button = event.target.closest('button[data-genre]');
        if (!button || button.dataset.genre === state.genre) return;
        state.genre = button.dataset.genre;
        setActiveFilter(button);
        loadMovies(true);
    });

    searchInput.addEventListener('input', () => {
        clearTimeout(searchTimer);
        searchTimer = setTimeout(applySearch, 450);
    });

    searchInput.addEventListener('keydown', event => {
        if (event.key === 'Enter') {
            clearTimeout(searchTimer);
            applySearch();
        }
    });

    loadMovies(true);
}

async function loadFeatured() {
    try {
        const data = await api('/trending/movie/week');
        const movies = data.results.filter(movie => movie.poster_path).slice(0, 4);
        if (movies.length === 0) return;

        featured.innerHTML = '';
        movies.forEach((movie, index) => {
            const card = createCard(movie);
            featured.appendChild(card);
            reveal(card, index);
        });
    } catch (error) {
        return;
    }
}

function markActiveLink() {
    const links = document.querySelectorAll('nav a');
    const current = location.pathname.split('/').pop() || 'index.html';
    const hasMatch = Array.from(links).some(link => link.getAttribute('href') === current);
    if (!hasMatch) return;
    links.forEach(link => link.classList.toggle('active', link.getAttribute('href') === current));
}

function addAttribution() {
    const footer = document.querySelector('footer');
    if (!footer || footer.querySelector('.tmdb-credit')) return;
    const line = document.createElement('p');
    line.className = 'tmdb-credit';
    line.textContent = 'This product uses the TMDB API but is not endorsed or certified by TMDB.';
    footer.appendChild(line);
}

markActiveLink();
addAttribution();

document.querySelectorAll('.section-title, .about-box > div:first-child').forEach((el, index) => reveal(el, index, true));

if (grid && searchInput && filters) initMovies();
if (featured) loadFeatured();