const CACHE_TTL_MS = 30 * 60 * 1000;
const UNIT_KEY = 'weather:unit';
const RECENT_CITIES_KEY = 'weather:recentCities';

const searchForm = document.querySelector('#search-form');
const cityInput = document.querySelector('#city-input');
const searchButton = document.querySelector('#search-button');
const message = document.querySelector('#message');
const cityResults = document.querySelector('#city-results');
const cityResultsList = document.querySelector('#city-results-list');
const currentWeather = document.querySelector('#current-weather');
const forecast = document.querySelector('#forecast');
const forecastGrid = document.querySelector('#forecast-grid');
const forecastCardTemplate = document.querySelector('#forecast-card-template');
const weatherCard = document.querySelector('.current-weather-card');
const weatherLocation = document.querySelector('#weather-location');
const weatherDescription = document.querySelector('#weather-description');
const weatherIcon = document.querySelector('#weather-icon');
const temperatureValue = document.querySelector('#temperature-value');
const apparentTemperature = document.querySelector('#apparent-temperature');
const humidity = document.querySelector('#humidity');
const windSpeed = document.querySelector('#wind-speed');
const unitToggle = document.querySelector('#unit-toggle');
const temperatureUnit = document.querySelector('#temperature-unit');
const recentCitiesSection = document.querySelector('#recent-cities');
const recentCitiesList = document.querySelector('#recent-cities-list');

let unit = readStorage(UNIT_KEY) === 'F' ? 'F' : 'C';
const savedCities = readStorage(RECENT_CITIES_KEY);
let recentCities = Array.isArray(savedCities) ? savedCities.slice(0, 5) : [];
let displayedWeather = null;

const WEATHER_CODES = [
  { codes: [0], label: 'صاف', icon: '☀️' },
  { codes: [1, 2], label: 'کمی ابری', icon: '🌤️' },
  { codes: [3], label: 'ابری', icon: '☁️' },
  { codes: [45, 48], label: 'مه', icon: '🌫️' },
  { codes: [51, 53, 55, 56, 57], label: 'نم‌نم باران', icon: '🌦️' },
  { codes: [61, 63, 65, 66, 67], label: 'باران', icon: '🌧️' },
  { codes: [71, 73, 75, 77], label: 'برف', icon: '❄️' },
  { codes: [80, 81, 82], label: 'رگبار باران', icon: '🌧️' },
  { codes: [85, 86], label: 'رگبار برف', icon: '🌨️' },
  { codes: [95, 96, 99], label: 'رعد و برق', icon: '⛈️' }
];

// Display a message inside the page.
function showMessage(text, isWarning = false) {
  message.textContent = text;
  message.classList.toggle('is-warning', isWarning);
}

// Disable the search button during a request.
function setLoading(isLoading, label = 'در حال جستجو…') {
  searchButton.disabled = isLoading;
  searchButton.textContent = isLoading ? label : 'جستجوی هوا';
  for (const button of recentCitiesList.children) {
    button.disabled = isLoading;
  }
}

// Return the shared weather description and icon.
function getWeatherInfo(code) {
  for (const weather of WEATHER_CODES) {
    if (weather.codes.includes(code)) return weather;
  }
  return { label: 'نامشخص', icon: '❔' };
}

// Format a measurement without losing zero or negative values.
function formatValue(value, unit) {
  if (value == null) return '—';
  return `${value.toLocaleString('fa-IR', { maximumFractionDigits: 1 })}${unit}`;
}

// Fetch matching cities from Open-Meteo.
async function searchCities(cityName) {
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(cityName)}&count=5&language=fa`;
  const response = await fetch(url);
  if (!response.ok) throw new Error('City search failed');
  const data = await response.json();
  return data.results ?? [];
}

// Fetch current and daily weather in a single request.
async function fetchWeather(city) {
  const params = new URLSearchParams({
    latitude: city.latitude,
    longitude: city.longitude,
    current: 'temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code,is_day',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
    timezone: 'auto',
    forecast_days: '7'
  });

  const response = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`);
  if (!response.ok) throw new Error('Weather request failed');
  return await response.json();
}

// Build a cache key from the selected city's coordinates.
function getCacheKey(city) {
  return `weather:${city.latitude},${city.longitude}`;
}

// Read JSON from storage, ignoring unavailable or invalid data.
function readStorage(key) {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
}

// Save JSON without blocking the app if storage is unavailable.
function saveStorage(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Keep the app usable without storage.
    return;
  }
}

// Read a saved forecast for the selected coordinates.
function readCache(city) {
  const entry = readStorage(getCacheKey(city));
  if (!Number.isFinite(entry?.savedAt) || !entry?.data?.current || !entry?.data?.daily) {
    return null;
  }
  const daily = entry.data.daily;
  const fields = ['time', 'weather_code', 'temperature_2m_max', 'temperature_2m_min', 'precipitation_probability_max'];
  if (!fields.every(field => Array.isArray(daily[field]) && daily[field].length === 7)) {
    return null;
  }
  return entry;
}

// Save the original Celsius forecast with its receipt time.
function saveCache(city, data) {
  saveStorage(getCacheKey(city), { savedAt: Date.now(), data });
}

// Convert a Celsius temperature only for display.
function formatTemperature(value, withUnit = true) {
  if (value == null) return '—';
  const temperature = unit === 'F' ? value * 9 / 5 + 32 : value;
  return formatValue(temperature, withUnit ? `°${unit}` : '°');
}

// Show the active unit and update the toggle label.
function renderUnit() {
  unitToggle.textContent = unit === 'C' ? '°C → °F' : '°F → °C';
  unitToggle.setAttribute('aria-pressed', String(unit === 'F'));
  unitToggle.setAttribute('aria-label', unit === 'C' ? 'تغییر واحد به فارنهایت' : 'تغییر واحد به سلسیوس');
  temperatureUnit.textContent = unit === 'C' ? 'سانتی‌گراد' : 'فارنهایت';
}

// Switch units using the original displayed data, without fetching again.
function toggleUnit() {
  unit = unit === 'C' ? 'F' : 'C';
  saveStorage(UNIT_KEY, unit);
  renderUnit();
  if (displayedWeather) {
    renderCurrentWeather(displayedWeather.city, displayedWeather.data.current);
    renderForecast(displayedWeather.data.daily);
  }
}

// Render recent locations as direct weather shortcuts.
function renderRecentCities() {
  recentCitiesList.replaceChildren();
  for (const city of recentCities) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'recent-city';
    button.textContent = `${city.name}، ${city.country ?? 'کشور نامشخص'}`;
    button.title = `${city.admin1 ?? 'استان نامشخص'}، ${city.country ?? 'کشور نامشخص'}`;
    button.disabled = searchButton.disabled;
    // Use the saved coordinates instead of searching again.
    button.addEventListener('click', () => loadWeather(city));
    recentCitiesList.append(button);
  }
  recentCitiesSection.hidden = recentCities.length === 0;
}

// Keep the last five viewed locations, newest first and without duplicates.
function rememberCity(city) {
  const key = getCacheKey(city);
  recentCities = [city, ...recentCities.filter(item => getCacheKey(item) !== key)].slice(0, 5);
  saveStorage(RECENT_CITIES_KEY, recentCities);
  renderRecentCities();
}

// Hide previous weather while a new location is being loaded.
function hideWeather() {
  displayedWeather = null;
  currentWeather.hidden = true;
  forecast.hidden = true;
}

// Show weather and remember the successfully viewed location.
function displayWeather(city, data) {
  renderCurrentWeather(city, data.current);
  renderForecast(data.daily);
  displayedWeather = { city, data };
  rememberCity(city);
}

// Render the current weather card using the selected location and API data.
function renderCurrentWeather(city, current) {
  const weather = getWeatherInfo(current.weather_code);
  const isNight = current.is_day === 0;

  weatherLocation.textContent = `${city.name}، ${city.country ?? 'نامشخص'}`;
  weatherDescription.textContent = weather.label;
  weatherIcon.textContent = isNight && current.weather_code === 0 ? '🌙' : weather.icon;
  temperatureValue.textContent = formatTemperature(current.temperature_2m, false);
  apparentTemperature.textContent = formatTemperature(current.apparent_temperature);
  humidity.textContent = formatValue(current.relative_humidity_2m, '٪');
  windSpeed.textContent = formatValue(current.wind_speed_10m, ' km/h');

  weatherCard.classList.toggle('is-night', isNight);
  currentWeather.hidden = false;
}

// Render seven daily cards from the parallel arrays in the API response.
function renderForecast(daily) {
  forecastGrid.replaceChildren();

  for (let index = 0; index < daily.time.length; index++) {
    const card = forecastCardTemplate.content.cloneNode(true);
    const day = index === 0 ? 'امروز' : new Date(daily.time[index]).toLocaleDateString('fa-IR', {
      weekday: 'long',
      timeZone: 'UTC'
    });
    const weather = getWeatherInfo(daily.weather_code[index]);
    const high = formatTemperature(daily.temperature_2m_max[index]);
    const low = formatTemperature(daily.temperature_2m_min[index]);
    const rain = formatValue(daily.precipitation_probability_max[index], '٪');

    card.querySelector('h3').textContent = day;
    const icon = card.querySelector('.forecast-icon');
    icon.textContent = weather.label === 'نامشخص' ? weather.label : weather.icon;
    icon.classList.toggle('is-unknown', weather.label === 'نامشخص');
    icon.setAttribute('aria-label', weather.label);
    icon.title = weather.label;
    card.querySelector('.forecast-high').textContent = high;
    card.querySelector('.forecast-low').textContent = low;
    card.querySelector('.forecast-rain').textContent = `بارش ${rain}`;

    forecastGrid.append(card);
  }

  forecast.hidden = false;
}

// Load weather for either an automatic or manual city selection.
async function loadWeather(city) {
  if (searchButton.disabled) return;

  cityResults.hidden = true;
  cityResultsList.replaceChildren();
  hideWeather();
  cityInput.value = city.name;
  showMessage('در حال دریافت وضعیت هوا…');
  setLoading(true, 'در حال دریافت هوا…');

  const cached = readCache(city);
  const age = cached ? Date.now() - cached.savedAt : Infinity;
  const isFresh = age >= 0 && age < CACHE_TTL_MS;
  const minutes = Math.floor(age / 60000).toLocaleString('fa-IR');

  try {
    if (isFresh) {
      displayWeather(city, cached.data);
      showMessage(`داده از حافظه موقت — ${minutes} دقیقه پیش`);
      return;
    }

    const data = await fetchWeather(city);
    displayWeather(city, data);
    saveCache(city, data);
    showMessage('');
  } catch {
    if (cached && age >= CACHE_TTL_MS) {
      displayWeather(city, cached.data);
      showMessage(`دریافت اطلاعات جدید ممکن نشد. داده‌ی قدیمی — ${minutes} دقیقه پیش`, true);
    } else {
      hideWeather();
      showMessage('دریافت وضعیت هوا ممکن نشد. دوباره تلاش کنید.', true);
    }
  } finally {
    setLoading(false);
  }
}

// Display matching cities as selectable buttons.
function renderCityResults(cities) {
  for (const city of cities) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'city-option';

    const name = document.createElement('span');
    name.className = 'city-option-name';
    name.textContent = city.name;

    const detail = document.createElement('span');
    detail.className = 'city-option-detail';
    detail.textContent = `${city.admin1 ?? 'استان نامشخص'}، ${city.country ?? 'کشور نامشخص'}`;

    button.append(name, detail);
    // Load weather for this city without another search request.
    button.addEventListener('click', () => loadWeather(city));
    cityResultsList.append(button);
  }
  cityResults.hidden = false;
}

// Handle form submission by click or Enter.
async function handleSearch(event) {
  event.preventDefault();
  if (searchButton.disabled) return;

  cityResults.hidden = true;
  cityResultsList.replaceChildren();
  hideWeather();
  const cityName = cityInput.value.trim();

  if (!cityName) {
    showMessage('لطفاً نام شهر را وارد کنید.');
    return;
  }

  showMessage('در حال جستجوی شهر…');
  setLoading(true);

  let cities;
  try {
    cities = await searchCities(cityName);
  } catch {
    showMessage('جستجوی شهر ممکن نشد. اتصال شبکه را بررسی کنید و دوباره تلاش کنید.', true);
    return;
  } finally {
    setLoading(false);
  }

  if (cities.length === 0) {
    showMessage('شهری با این نام پیدا نشد');
  } else if (cities.length === 1) {
    await loadWeather(cities[0]);
  } else {
    showMessage('لطفاً یکی از شهرهای زیر را انتخاب کنید.');
    renderCityResults(cities);
  }
}

searchForm.addEventListener('submit', handleSearch);
unitToggle.addEventListener('click', toggleUnit);
renderUnit();
renderRecentCities();
