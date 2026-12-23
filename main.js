var PAGE = 11;

var $ = function(id) {
  return document.getElementById(id);
};

var av = window.webapis && window.webapis.avplay;

var all = [];
var channels = [];
var selected = 0;
var section = null;
var category = null;
var view = 'sections';
var seriesParent = null;
var credentials = null;
var playing = null;
var previousLiveId = null;
var hideTimer = null;
var requestNumber = 0;

var SECTIONS = {
  live: 'Live tv',
  movie: 'Films',
  series: 'Series'
};

function status(message, kind) {
  $('message').textContent = message || '';
  $('status').className = message ? (kind || '') : 'hidden';
}

function cleanServer(value) {
  return (value || '').trim()
    .replace(/\/+$/, '')
    .replace(/\/player_api\.php.*$/i, '');
}

function preloadedConfig() {
  var query = {};

  try {
    var params = new URLSearchParams(window.location.search);
    ['server', 'username', 'password'].forEach(function(key) {
      var value = params.get(key);
      if (value) query[key] = value;
    });
  } catch (e) {}

  var config = {
    server: query.server || IPTV_CONFIG.server,
    username: query.username || IPTV_CONFIG.username,
    password: query.password || IPTV_CONFIG.password
  };

  if (!/^https?:\/\//i.test(config.server)) {
    config.server = 'http://' + config.server;
  }

  return config;
}

function apiUrl(action, extra) {
  var params =
    'username=' + encodeURIComponent(credentials.username) +
    '&password=' + encodeURIComponent(credentials.password);

  if (action) {
    params += '&action=' + encodeURIComponent(action);
  }

  if (extra) {
    Object.keys(extra).forEach(function(key) {
      params += '&' + encodeURIComponent(key) +
        '=' + encodeURIComponent(extra[key]);
    });
  }

  return credentials.server + '/player_api.php?' + params;
}

function requestJson(url) {
  return fetch(url, {
    method: 'GET',
    cache: 'no-store'
  }).then(function(response) {
    if (!response.ok) {
      throw new Error('HTTP ' + response.status);
    }
    return response.text();
  }).then(function(body) {
    var data;

    try {
      data = JSON.parse(body);
    } catch (e) {
      throw new Error(
        'Server geeft geen JSON terug. Controleer het serveradres.'
      );
    }

    if (data && data.user_info && data.user_info.auth === 0) {
      throw new Error('Gebruikersnaam of wachtwoord is ongeldig.');
    }

    return data;
  });
}

function asArray(value) {
  return Array.isArray(value) ? value : [];
}

function categoryMap(items) {
  var map = {};

  asArray(items).forEach(function(item) {
    map[String(item.category_id)] =
      item.category_name || 'Overig';
  });

  return map;
}

function makeItems(streams, names, type) {
  return asArray(streams).map(function(item) {
    var id = item.stream_id || item.series_id;

    var group =
      names[String(item.category_id)] ||
      item.category_name ||
      'Overig';

    var extension =
      item.container_extension ||
      (type === 'live' ? 'ts' : 'mp4');

    var url = '';

    if (type === 'live') {
      url = credentials.server + '/live/' +
        encodeURIComponent(credentials.username) + '/' +
        encodeURIComponent(credentials.password) + '/' +
        id + '.' + extension;
    }

    if (type === 'movie') {
      url = credentials.server + '/movie/' +
        encodeURIComponent(credentials.username) + '/' +
        encodeURIComponent(credentials.password) + '/' +
        id + '.' + extension;
    }

    return {
      id: id,
      name: item.name || item.title || 'Naamloos',
      group: group,
      type: type,
      url: url,
      series_id: type === 'series' ? id : null
    };
  });
}

function setConnected(connected) {
  ['server', 'username', 'password', 'connect'].forEach(function(id) {
    $(id).className = connected ? 'hidden' : '';
  });
  $('disconnect').className = connected ? '' : 'hidden';
  $('prevChannel').className = connected ? '' : 'hidden';
}

function disconnect() {
  ++requestNumber;
  credentials = null;
  all = [];
  channels = [];
  selected = 0;
  section = null;
  category = null;
  view = 'sections';
  seriesParent = null;
  playing = null;

  setConnected(false);
  $('head').className = 'hidden';
  $('list').textContent = '';
  $('controls').className = 'hidden';

  try {
    if (av) {
      av.stop();
      av.close();
    } else {
      $('video').pause();
      $('video').removeAttribute('src');
    }
  } catch (e) {}

  status('Verbinding verbroken.');
  setMenu(true);
  $('server').focus();
}

function saveLiveCache(server, username, items) {
  try {
    localStorage.setItem('iptv_live_cache', JSON.stringify({
      server: server,
      username: username,
      items: items
    }));
  } catch (e) {}
}

function loadLiveCache(server, username) {
  try {
    var cache = JSON.parse(localStorage.getItem('iptv_live_cache') || 'null');

    if (cache &&
        cache.server === server &&
        cache.username === username &&
        Array.isArray(cache.items) &&
        cache.items.length) {
      return cache.items;
    }
  } catch (e) {}

  return null;
}

function connect() {
  setConnected(false);
  var server = cleanServer($('server').value);
  var username = $('username').value.trim();
  var password = $('password').value;

  if (!server || !username || !password) {
    status(
      'Vul server, gebruikersnaam en wachtwoord in.',
      'error'
    );
    return;
  }

  if (!/^https?:\/\//i.test(server)) {
    server = 'http://' + server;
  }

  credentials = {
    server: server,
    username: username,
    password: password
  };

  var thisRequest = ++requestNumber;

  status('Account en zenderlijsten laden...', 'loading');

  requestJson(apiUrl()).then(function(account) {
    if (thisRequest !== requestNumber) return;

    if (!account || !account.user_info) {
      throw new Error('Geen geldig Xtream-accountantwoord ontvangen.');
    }

    if (account.user_info.auth === 0) {
      throw new Error('Account niet geautoriseerd.');
    }

    return Promise.all([
      requestJson(apiUrl('get_live_categories')),
      requestJson(apiUrl('get_live_streams')),
      requestJson(apiUrl('get_vod_categories')),
      requestJson(apiUrl('get_vod_streams')),
      requestJson(apiUrl('get_series_categories')),
      requestJson(apiUrl('get_series'))
    ]);
  }).then(function(results) {
    if (!results || thisRequest !== requestNumber) return;

    var liveCats = categoryMap(results[0]);
    var vodCats = categoryMap(results[2]);
    var seriesCats = categoryMap(results[4]);

    all = []
      .concat(makeItems(results[1], liveCats, 'live'))
      .concat(makeItems(results[3], vodCats, 'movie'))
      .concat(makeItems(results[5], seriesCats, 'series'));

    if (!all.length) {
      throw new Error('Geen zenders, films of series gevonden.');
    }

    saveLiveCache(server, username, all.filter(function(item) {
      return item.type === 'live';
    }));

    showSections();
    setConnected(true);

    status('Verbonden. ' + all.length + ' items geladen.');

    try {
      localStorage.setItem('iptv_server', server);
      localStorage.setItem('iptv_username', username);
    } catch (e) {}

    var liveChannels = all.filter(function(item) {
      return item.type === 'live';
    });

    if (liveChannels.length) {
      var lastChannelId = '';

      try {
        lastChannelId = localStorage.getItem('iptv_last_channel_id') || '';
      } catch (e) {}

      var lastIndex = liveChannels.findIndex(function(item) {
        return String(item.id) === lastChannelId;
      });

      if (lastIndex < 0) lastIndex = 0;

      section = 'live';
      category = '';
      view = 'items';
      channels = liveChannels;
      selected = lastIndex;
      render();
      setMenu(false);
      play(channels[selected]);
    }

    $('password').blur();

  }).catch(function(error) {
    if (thisRequest !== requestNumber) return;

    setConnected(false);
    status(
      'Verbinden mislukt: ' + error.message +
      '. Controleer gegevens en API-toegang.',
      'error'
    );
  });
}

function itemsInSection() {
  return all.filter(function(item) {
    return item.type === section;
  });
}

function showSections() {
  view = 'sections';
  section = null;
  category = null;
  seriesParent = null;

  channels = Object.keys(SECTIONS).map(function(key) {
    return {
      name: SECTIONS[key],
      count: all.filter(function(item) {
        return item.type === key;
      }).length,
      section: key
    };
  });

  selected = 0;
  render();
}

function showCategories() {
  view = 'categories';

  var counts = {};

  itemsInSection().forEach(function(item) {
    counts[item.group] = (counts[item.group] || 0) + 1;
  });

  var names = Object.keys(counts).sort(function(a, b) {
    var aUpper = a.toUpperCase();
    var bUpper = b.toUpperCase();
    var aPriority =
      aUpper.indexOf('VIAPLAY') !== -1 ? 0 :
      aUpper.indexOf('NL') !== -1 ? 1 : 2;
    var bPriority =
      bUpper.indexOf('VIAPLAY') !== -1 ? 0 :
      bUpper.indexOf('NL') !== -1 ? 1 : 2;

    if (aPriority !== bPriority) return aPriority - bPriority;
    return a.localeCompare(b);
  });

  channels = [{
    name: 'Alles',
    count: itemsInSection().length,
    category: ''
  }].concat(names.map(function(name) {
    return {
      name: name,
      count: counts[name],
      category: name
    };
  }));

  selected = 0;
  render();
}

function openCategory(name) {
  view = 'items';
  category = name || '';

  channels = itemsInSection().filter(function(item) {
    return !category || item.group === category;
  });

  selected = 0;
  render();
}

function showEpisodes(series) {
  status('Afleveringen laden...', 'loading');

  requestJson(apiUrl('get_series_info', {
    series_id: series.series_id
  })).then(function(data) {
    var episodes = [];
    var seasons = data && data.episodes ? data.episodes : {};

    Object.keys(seasons)
      .sort(function(a, b) {
        return Number(a) - Number(b);
      })
      .forEach(function(season) {
        asArray(seasons[season]).forEach(function(episode) {
          var id = episode.id || episode.stream_id;
          var extension = episode.container_extension || 'mp4';

          episodes.push({
            id: id,
            name: 'S' + season + ' · ' +
              (episode.episode_num || '') + ' · ' +
              (episode.title || 'Aflevering'),
            type: 'series',
            url: credentials.server + '/series/' +
              encodeURIComponent(credentials.username) + '/' +
              encodeURIComponent(credentials.password) + '/' +
              id + '.' + extension
          });
        });
      });

    if (!episodes.length) {
      throw new Error('Geen afleveringen gevonden.');
    }

    seriesParent = series;
    view = 'episodes';
    channels = episodes;
    selected = 0;

    render();
    status('');

  }).catch(function(error) {
    status('Afleveringen laden mislukt: ' + error.message, 'error');
  });
}

function choose() {
  var item = channels[selected];

  if (!item) return;

  if (view === 'sections') {
    if (!item.count) {
      return status('Geen ' + item.name.toLowerCase() + ' beschikbaar.');
    }

    section = item.section;
    showCategories();
    status('');

  } else if (view === 'categories') {
    openCategory(item.category);

  } else if (view === 'items' && item.type === 'series') {
    showEpisodes(item);

  } else {
    setMenu(false);
    play(item);
  }
}

function addText(parent, text) {
  var span = document.createElement('span');
  span.textContent = text;
  parent.appendChild(span);
}

function render() {
  var list = $('list');

  list.textContent = '';

  $('head').className = channels.length ? '' : 'hidden';

  if (view === 'sections') {
    $('title').textContent = 'Wat wil je kijken?';
  } else if (view === 'categories') {
    $('title').textContent = '‹ ' + SECTIONS[section];
  } else if (view === 'episodes') {
    $('title').textContent = '‹ ' +
      (seriesParent ? seriesParent.name : 'Afleveringen');
  } else {
    $('title').textContent = '‹ ' + SECTIONS[section] +
      ': ' + (category || 'Alles');
  }

  $('pos').textContent = channels.length
    ? (selected + 1) + ' / ' + channels.length
    : '';

  var start = Math.floor(selected / PAGE) * PAGE;

  channels.slice(start, start + PAGE).forEach(function(item, index) {
    var li = document.createElement('li');

    var isSection = view === 'sections';
    var isCategory = view === 'categories';

    li.className =
      (isSection || isCategory ? 'cat' : 'channel') +
      (isSection ? ' ' + item.section : '') +
      (start + index === selected ? ' sel' : '');

    addText(li, item.name);

    if (isSection || isCategory) {
      addText(li, item.count + ' ›');
    }

    list.appendChild(li);
  });
}

function back() {
  if (view === 'episodes') {
    view = 'items';

    channels = itemsInSection().filter(function(item) {
      return !category || item.group === category;
    });

    selected = Math.max(0, channels.indexOf(seriesParent));
    render();

  } else if (view === 'items') {
    showCategories();

  } else if (view === 'categories') {
    showSections();

  } else {
    askExit();
  }
}

function move(step) {
  if (!channels.length) return;

  selected = (selected + step + channels.length) % channels.length;
  render();
}

function isVod() {
  return playing !== null && playing.type !== 'live';
}

function showChannelInfo() {
  if (!playing) {
    status('Geen zender geselecteerd.');
    return;
  }

  var category = playing.group ? ' · ' + playing.group : '';
  status(playing.name + category);

  clearTimeout(hideTimer);
  hideTimer = setTimeout(function() {
    status('');
  }, 5000);
}

function setMenu(visible) {
  if (!visible && document.activeElement) {
    document.activeElement.blur();
  }

  $('menu').className = visible ? '' : 'hidden';
  $('toggle').className = 'hidden';
  $('toggle').textContent = visible ? 'Menu verbergen' : 'Menu tonen';
}

function toggleMenu() {
  var opening = $('menu').className === 'hidden';
  setMenu(opening);

  if (opening) {
    (credentials ? $('disconnect') : $('hideMenu')).focus();
  }
}

function isPaused() {
  try {
    return av ? av.getState() === 'PAUSED' : $('video').paused;
  } catch (e) {
    return $('video').paused;
  }
}

function clock(ms) {
  var seconds = Math.floor((ms || 0) / 1000);

  var pad = function(n) {
    return (n < 10 ? '0' : '') + n;
  };

  return Math.floor(seconds / 3600) + ':' +
    pad(Math.floor(seconds / 60) % 60) + ':' +
    pad(seconds % 60);
}

function updateControls() {
  if (!isVod()) return;

  try {
    var now = av
      ? av.getCurrentTime()
      : $('video').currentTime * 1000;

    var total = av
      ? av.getDuration()
      : ($('video').duration || 0) * 1000;

    $('pp').textContent = isPaused() ? 'Afspelen' : 'Pauze';
    $('progress').value = total ? now / total : 0;
    $('time').textContent = clock(now) + ' / ' + clock(total);
  } catch (e) {}
}

function showControls() {
  if (!isVod()) return;

  $('controls').className = '';
  updateControls();

  clearTimeout(hideTimer);

  hideTimer = setTimeout(function() {
    if (!isPaused() &&
        !$('controls').contains(document.activeElement)) {
      $('controls').className = 'hidden';
    }
  }, 5000);
}

function setPlayback(action) {
  if (!isVod()) return;

  var pause = action === 'pause' ||
    (action === 'toggle' && !isPaused());

  try {
    if (av) {
      if (pause) av.pause();
      else av.play();
    } else if (pause) {
      $('video').pause();
    } else {
      $('video').play();
    }
  } catch (e) {
    status('Bediening mislukt: ' + e.message, 'error');
  }

  showControls();
}

function seek(seconds) {
  if (!isVod()) return;

  try {
    if (!av) {
      $('video').currentTime += seconds;
    } else if (seconds > 0) {
      av.jumpForward(seconds * 1000);
    } else {
      av.jumpBackward(-seconds * 1000);
    }
  } catch (e) {
    status('Spoelen lukt niet.', 'error');
  }

  showControls();
}

function play(item) {
  if (item.type === 'live') {
    if (playing && playing.type === 'live' &&
        String(playing.id) !== String(item.id)) {
      previousLiveId = String(playing.id);
    } else if (!playing && previousLiveId === null) {
      var savedId = '';
      try {
        savedId = localStorage.getItem('iptv_last_channel_id') || '';
      } catch (e) {}
      if (savedId && String(savedId) !== String(item.id)) {
        previousLiveId = savedId;
      }
    }

    try {
      localStorage.setItem('iptv_last_channel_id', String(item.id));
    } catch (e) {}
  }

  playing = item;

  $('controls').className = 'hidden';
  status('Verbinden met ' + item.name + '...', 'loading');

  if (!av) {
    $('video').className = '';

    $('video').onwaiting = function() {
      status('Bufferen...', 'loading');
    };

    $('video').onplaying = function() {
      status('');
    };

    $('video').onerror = function() {
      status('Afspelen mislukt. Controleer de stream.', 'error');
    };

    $('video').src = item.url;

    var promise = $('video').play();

    if (promise && promise.catch) {
      promise.catch(function() {
        status('Stream niet ondersteund of afspelen geblokkeerd.', 'error');
      });
    }

    showControls();
    return;
  }

  try {
    try { av.stop(); } catch (e) {}
    try { av.close(); } catch (e) {}

    av.open(item.url);
    av.setDisplayRect(0, 0, 1920, 1080);

    av.setListener({
      onbufferingstart: function() {
        status('Bufferen...', 'loading');
      },
      onbufferingcomplete: function() {
        status('');
      },
      onstreamcompleted: function() {
        status('Afspelen voltooid.');
      },
      onerror: function(error) {
        status('Afspelen mislukt: ' + error, 'error');
      }
    });

    av.prepareAsync(function() {
      av.play();
      status('');
      showControls();
    }, function(error) {
      status('Stream voorbereiden mislukt: ' + error, 'error');
    });

  } catch (error) {
    status('Afspelen mislukt: ' + error.message, 'error');
  }
}

var lastFocus = null;

function askExit() {
  lastFocus = document.activeElement;
  $('confirm').className = '';
  $('no').focus();
}

function closeConfirm() {
  $('confirm').className = 'hidden';

  if (lastFocus && lastFocus !== document.body) {
    lastFocus.focus();
  }
}

function previousChannel() {
  var liveChannels = all.filter(function(item) {
    return item.type === 'live';
  });

  if (!liveChannels.length) {
    status('Geen live zenders beschikbaar.');
    return;
  }

  var target = previousLiveId
    ? liveChannels.find(function(item) {
        return String(item.id) === String(previousLiveId);
      })
    : null;

  if (!target && playing) {
    var currentIndex = liveChannels.findIndex(function(item) {
      return String(item.id) === String(playing.id);
    });
    var index = currentIndex < 0
      ? 0
      : (currentIndex - 1 + liveChannels.length) % liveChannels.length;
    target = liveChannels[index];
  }

  section = 'live';
  category = '';
  view = 'items';
  channels = liveChannels;
  selected = liveChannels.findIndex(function(item) {
    return String(item.id) === String(target.id);
  });
  render();
  setMenu(false);
  play(channels[selected]);
}

function zapChannel(step) {
  var liveChannels = all.filter(function(item) {
    return item.type === 'live';
  });

  if (!liveChannels.length) return;

  var currentIndex = liveChannels.findIndex(function(item) {
    return playing && String(item.id) === String(playing.id);
  });

  if (currentIndex < 0) currentIndex = 0;
  var nextIndex = (currentIndex + step + liveChannels.length) %
    liveChannels.length;

  section = 'live';
  category = '';
  view = 'items';
  channels = liveChannels;
  selected = nextIndex;
  render();
  setMenu(false);
  play(channels[selected]);
}

function saveLastLiveChannel() {
  if (!playing || playing.type !== 'live') return;

  try {
    localStorage.setItem('iptv_last_channel_id', String(playing.id));
  } catch (e) {}
}

function quit() {
  saveLastLiveChannel();

  if (window.tizen) {
    tizen.application.getCurrentApplication().exit();
  } else {
    window.close();
  }
}

$('connect').addEventListener('click', connect);
$('disconnect').addEventListener('click', disconnect);
$('hideMenu').addEventListener('click', function() {
  setMenu(false);
});
$('prevChannel').addEventListener('click', previousChannel);
$('no').addEventListener('click', closeConfirm);
$('yes').addEventListener('click', quit);
$('toggle').addEventListener('click', toggleMenu);

window.addEventListener('beforeunload', saveLastLiveChannel);

document.addEventListener('visibilitychange', function() {
  if (document.hidden) saveLastLiveChannel();
});

$('rew').addEventListener('click', function() {
  seek(-10);
});

$('fwd').addEventListener('click', function() {
  seek(30);
});

$('pp').addEventListener('click', function() {
  setPlayback('toggle');
});

if (window.tizen && tizen.tvinputdevice) {
  [
    'ChannelUp',
    'ChannelDown',
    'ColorF0Red',
    'MediaPlayPause',
    'MediaPlay',
    'MediaPause',
    'MediaRewind',
    'MediaFastForward'
  ].forEach(function(key) {
    try {
      tizen.tvinputdevice.registerKey(key);
    } catch (e) {}
  });
}

document.addEventListener('keydown', function(e) {
  var code = e.keyCode;

  if ($('confirm').className !== 'hidden') {
    e.preventDefault();

    if (code === 37) $('no').focus();
    else if (code === 39) $('yes').focus();
    else if (code === 13) {
      if (document.activeElement === $('yes')) quit();
      else closeConfirm();
    }
    else if (code === 10009) closeConfirm();

    return;
  }

  if (code === 403) {
    toggleMenu();
    return;
  }

  if (code === 427 || code === 428) {
    e.preventDefault();
    zapChannel(code === 427 ? 1 : -1);
    return;
  }

  if (code === 10252 || code === 415) {
    if ($('menu').className === 'hidden') {
      setMenu(true);
      (credentials ? $('disconnect') : $('hideMenu')).focus();
      return;
    }
    setPlayback('toggle');
    return;
  }

  if (code === 19) {
    if ($('menu').className === 'hidden') {
      setMenu(true);
      (credentials ? $('disconnect') : $('hideMenu')).focus();
      return;
    }
    setPlayback('pause');
    return;
  }

  if (code === 412) {
    seek(-10);
    return;
  }

  if (code === 417) {
    seek(30);
    return;
  }

  var menuOpen = $('menu').className !== 'hidden';
  var active = document.activeElement;
  var inputs = ['server', 'username', 'password'];
  var inputIndex = inputs.indexOf(active.id);

  if (inputIndex !== -1) {
    if (code === 13 && active.id === 'password') {
      e.preventDefault();
      connect();
    } else if (code === 40) {
      e.preventDefault();

      if (inputIndex < 2) {
        $(inputs[inputIndex + 1]).focus();
      } else {
        $('connect').focus();
      }
    } else if (code === 38) {
      e.preventDefault();

      if (inputIndex > 0) {
        $(inputs[inputIndex - 1]).focus();
      } else {
        $('hideMenu').focus();
      }
    } else if (code === 10009) {
      active.blur();
    }

    return;
  }

  if (active.id === 'connect') {
    if (code === 13) {
      e.preventDefault();
      connect();
    } else if (code === 37) {
      $('password').focus();
    } else if (code === 39) {
      $('hideMenu').focus();
    } else if (code === 38) {
      $('password').focus();
    } else if (code === 40) {
      $('hideMenu').focus();
    } else if (code === 10009 && !all.length) {
      askExit();
    }

    return;
  }

  if (active.id === 'disconnect') {
    if (code === 13) {
      e.preventDefault();
      disconnect();
    } else if (code === 37) {
      $('hideMenu').focus();
    } else if (code === 39) {
      $('hideMenu').focus();
    } else if (code === 10009) {
      active.blur();
    } else if (code === 38) {
      active.blur();
      selected = 0;
      render();
    } else if (code === 40) {
      $('hideMenu').focus();
    }
    return;
  }

  if (active.id === 'prevChannel') {
    if (code === 13) {
      e.preventDefault();
      previousChannel();
    } else if (code === 38) {
      $('hideMenu').focus();
    } else if (code === 40) {
      active.blur();
      if (channels.length) {
        selected = 0;
        render();
      }
    } else if (code === 37 || code === 39) {
      $('hideMenu').focus();
    }
    return;
  }

  if (active.id === 'hideMenu') {
    if (code === 13) {
      e.preventDefault();
      setMenu(false);
    } else if (code === 37) {
      if (credentials) $('disconnect').focus();
      else $('connect').focus();
    } else if (code === 39) {
      if (credentials) $('disconnect').focus();
      else $('connect').focus();
    } else if (code === 38) {
      if (credentials) $('disconnect').focus();
      else $('connect').focus();
    } else if (code === 40) {
      if (credentials) {
        $('prevChannel').focus();
      } else       if (credentials) {
        $('prevChannel').focus();
      } else if (channels.length) {
        active.blur();
        selected = 0;
        render();
      }
    }
    return;
  }

  if (['rew', 'pp', 'fwd', 'toggle'].indexOf(active.id) !== -1) {
    e.preventDefault();

    var bar = isVod()
      ? ['rew', 'pp', 'fwd', 'toggle']
      : ['toggle'];

    var at = bar.indexOf(active.id);

    if (code === 37 && at > 0) {
      $(bar[at - 1]).focus();
    } else if (code === 39 && at < bar.length - 1) {
      $(bar[at + 1]).focus();
    } else if (code === 13) {
      $(active.id).click();
    } else if (code === 38 || code === 40 || code === 10009) {
      active.blur();

      if (menuOpen) $('server').focus();
    }

    return;
  }

  if (!menuOpen) {
    if (code === 10009 || (code === 13 && !isVod())) {
      if (code === 13) showChannelInfo();
      else setMenu(true);
    } else if (code === 13) {
      setPlayback('toggle');
    } else if (code === 37) {
      seek(-10);
    } else if (code === 39) {
      seek(30);
    } else if (code === 38 || code === 40) {
      showControls();
    }

    return;
  }

  switch (code) {
    case 38:
      if (selected === 0) {
        if (credentials) $('prevChannel').focus();
        else $('hideMenu').focus();
      }
      else move(-1);
      break;

    case 40:
      move(1);
      break;

    case 37:
      if (view !== 'sections') back();
      break;

    case 39:
      e.preventDefault();
      if (channels.length) choose();
      break;

    case 427:
    case 428:
      break;

    case 13:
      if (channels.length) choose();
      else $('server').focus();
      break;

    case 10009:
      if (view !== 'sections') back();
      else askExit();
      break;
  }
});

// // Server en gebruikersnaam onthouden.
// // Wachtwoord wordt niet lokaal opgeslagen.
// try {
//   $('server').value = localStorage.getItem('iptv_server') || '';
//   $('username').value = localStorage.getItem('iptv_username') || '';
// } catch (e) {}

// $('server').focus();

// Preloaded IPTV credentials
var IPTV_CONFIG = window.IPTV_CONFIG || {
  server: '',
  username: '',
  password: ''
};

// Automatically fill in credentials from the URL, or from IPTV_CONFIG.
var startupConfig = preloadedConfig();
$('server').value = startupConfig.server;
$('username').value = startupConfig.username;
$('password').value = startupConfig.password;
setMenu(true);

var cachedLiveChannels = loadLiveCache(
  startupConfig.server,
  startupConfig.username
);

if (cachedLiveChannels) {
  credentials = {
    server: startupConfig.server,
    username: startupConfig.username,
    password: startupConfig.password
  };
  all = cachedLiveChannels;
  section = 'live';
  category = '';
  view = 'items';
  channels = cachedLiveChannels;

  var cachedLastId = '';
  try {
    cachedLastId = localStorage.getItem('iptv_last_channel_id') || '';
  } catch (e) {}

  selected = cachedLiveChannels.findIndex(function(item) {
    return String(item.id) === cachedLastId;
  });
  if (selected < 0) selected = 0;

  setConnected(true);
  render();
  setMenu(false);
  play(channels[selected]);
  status('Zenderlijst uit cache geladen.');
}

// Automatically connect after the page and scripts have initialized.
setTimeout(connect, 0);

setInterval(updateControls, 500);
