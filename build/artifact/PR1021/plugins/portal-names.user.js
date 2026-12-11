// ==UserScript==
// @author         ZasoGD
// @name           IITC plugin: Portal Names
// @category       Layer
// @version        0.2.5.20261211.180852
// @description    Show portal names on the map.
// @id             portal-names
// @namespace      https://github.com/IITC-CE/ingress-intel-total-conversion
// @updateURL      https://iitc.app/build/artifact/PR1021/plugins/portal-names.meta.js
// @downloadURL    https://iitc.app/build/artifact/PR1021/plugins/portal-names.user.js
// @match          https://intel.ingress.com/*
// @match          https://intel-x.ingress.com/*
// @icon           https://iitc.app/extras/plugin-icons/portal-names.svg
// @grant          none
// ==/UserScript==

function wrapper(plugin_info) {
// ensure plugin framework is there, even if iitc is not yet loaded
if(typeof window.plugin !== 'function') window.plugin = function() {};

//PLUGIN AUTHORS: writing a plugin outside of the IITC build environment? if so, delete these lines!!
//(leaving them in place might break the 'About IITC' page or break update checks)
plugin_info.buildName = 'test';
plugin_info.dateTimeVersion = '2026-12-11-180852';
plugin_info.pluginId = 'portal-names';
//END PLUGIN AUTHORS NOTE

/* exported setup, changelog --eslint */
/* global IITC, L -- eslint */

var changelog = [
  { version: '0.2.5', changes: ['Refactoring: update Leaflet API usage'] },
  {
    version: '0.2.4',
    changes: ['Refactoring: fix eslint'],
  },
  {
    version: '0.2.3',
    changes: ['Version upgrade due to a change in the wrapper: plugin icons are now vectorized'],
  },
  {
    version: '0.2.2',
    changes: ['Version upgrade due to a change in the wrapper: added plugin icon'],
  },
];

// use own namespace for plugin
window.plugin.portalNames = function () {};

window.plugin.portalNames.NAME_WIDTH = 80;
window.plugin.portalNames.NAME_HEIGHT = 23;

window.plugin.portalNames.labelLayers = {};
window.plugin.portalNames.labelLayerGroup = null;

window.plugin.portalNames.setupCSS = function () {
  $('<style>')
    .prop('type', 'text/css')
    .html(
      '' +
        '.plugin-portal-names{' +
        'color:#FFFFBB;' +
        'font-size:11px;line-height:12px;' +
        'text-align:center;padding: 2px;' + // padding needed so shadow doesn't clip
        'overflow:hidden;' +
        // could try this if one-line names are used
        //    +'white-space: nowrap;text-overflow:ellipsis;'

        // webkit-only multiline ellipsis
        'display: -webkit-box;' +
        '-webkit-line-clamp: 2;' +
        '-webkit-box-orient: vertical;' +
        'text-shadow: 0 0 1px black, 0 0 1em black, 0 0 0.2em black;' +
        'pointer-events:none;' +
        '}'
    )
    .appendTo('head');
};

window.plugin.portalNames.removeLabel = function (guid) {
  var previousLayer = window.plugin.portalNames.labelLayers[guid];
  if (previousLayer) {
    window.plugin.portalNames.labelLayerGroup.removeLayer(previousLayer);
    delete window.plugin.portalNames.labelLayers[guid];
  }
};

window.plugin.portalNames.addLabel = function (guid, latLng) {
  var previousLayer = window.plugin.portalNames.labelLayers[guid];
  if (!previousLayer) {
    var d = window.portals[guid].options.data;
    var portalName = d.title;

    var label = new L.Marker(latLng, {
      icon: new L.DivIcon({
        className: 'plugin-portal-names',
        iconAnchor: [window.plugin.portalNames.NAME_WIDTH / 2, 0],
        iconSize: [window.plugin.portalNames.NAME_WIDTH, window.plugin.portalNames.NAME_HEIGHT],
        html: portalName,
      }),
      guid: guid,
      interactive: false,
    });
    window.plugin.portalNames.labelLayers[guid] = label;
    label.addTo(window.plugin.portalNames.labelLayerGroup);
  }
};

window.plugin.portalNames.clearAllPortalLabels = function () {
  for (var guid in window.plugin.portalNames.labelLayers) {
    window.plugin.portalNames.removeLabel(guid);
  }
};

// puts the points in a grid of cells of the given size, and returns a function telling whether any point within
// a rectangle, edges included, passes a test: only the points in the cells the rectangle touches are looked at
const pointGrid = (points, cellWidth, cellHeight) => {
  const rows = new Map();
  for (const point of points) {
    const cx = Math.floor(point.x / cellWidth);
    const cy = Math.floor(point.y / cellHeight);
    let row = rows.get(cy);
    if (!row) rows.set(cy, (row = new Map()));
    const cell = row.get(cx);
    if (cell) cell.push(point);
    else row.set(cx, [point]);
  }

  return (minX, minY, maxX, maxY, test) => {
    const lastX = Math.floor(maxX / cellWidth);
    const lastY = Math.floor(maxY / cellHeight);
    for (let cy = Math.floor(minY / cellHeight); cy <= lastY; cy++) {
      const row = rows.get(cy);
      if (!row) continue;
      for (let cx = Math.floor(minX / cellWidth); cx <= lastX; cx++) {
        const cell = row.get(cx);
        if (!cell) continue;
        for (const other of cell) {
          if (other.x >= minX && other.x <= maxX && other.y >= minY && other.y <= maxY && test(other)) return true;
        }
      }
    }
    return false;
  };
};

window.plugin.portalNames.updatePortalLabels = function () {
  // as this is called every time layers are toggled, there's no point in doing it when the leyer is off
  if (!window.map.hasLayer(window.plugin.portalNames.labelLayerGroup)) {
    return;
  }

  const width = window.plugin.portalNames.NAME_WIDTH;
  const height = window.plugin.portalNames.NAME_HEIGHT;

  const points = [];
  for (const guid in window.portals) {
    var p = window.portals[guid];
    if (p._map && p.options.data.title) {
      // only consider portals added to the map and with a title
      const { x, y } = window.map.project(p.getLatLng());
      points.push({ guid, x, y });
    }
  }

  // a portal gets no name when another portal is within the rectangle below it, which is twice as wide as the name
  // so that two names do not overlap left or right
  const someInRect = pointGrid(points, width, height);
  const wanted = new Set();
  for (const point of points) {
    if (!someInRect(point.x - width, point.y, point.x + width, point.y + height, (other) => other !== point)) {
      wanted.add(point.guid);
    }
  }

  // remove any not wanted
  for (const guid in window.plugin.portalNames.labelLayers) {
    if (!wanted.has(guid)) {
      window.plugin.portalNames.removeLabel(guid);
    }
  }

  // and add those we do
  for (const guid of wanted) {
    window.plugin.portalNames.addLabel(guid, window.portals[guid].getLatLng());
  }
};

// ass calculating portal marker visibility can take some time when there's lots of portals shown, we'll do it on
// a short timer. this way it doesn't get repeated so much
window.plugin.portalNames.delayedUpdatePortalLabels = function (wait) {
  if (window.plugin.portalNames.timer === undefined) {
    window.plugin.portalNames.timer = setTimeout(function () {
      window.plugin.portalNames.timer = undefined;
      window.plugin.portalNames.updatePortalLabels();
    }, wait * 1000);
  }
};

var setup = function () {
  window.plugin.portalNames.setupCSS();

  window.plugin.portalNames.labelLayerGroup = new L.LayerGroup();
  window.layerChooser.addOverlay(window.plugin.portalNames.labelLayerGroup, 'Portal Names');

  IITC.hooks.on('requestFinished', function () {
    setTimeout(function () {
      window.plugin.portalNames.delayedUpdatePortalLabels(3.0);
    }, 1);
  });
  IITC.hooks.on('mapDataRefreshEnd', function () {
    window.plugin.portalNames.delayedUpdatePortalLabels(0.5);
  });
  window.map.on('overlayadd overlayremove', function () {
    setTimeout(function () {
      window.plugin.portalNames.delayedUpdatePortalLabels(1.0);
    }, 1);
  });
  window.map.on('zoomend', window.plugin.portalNames.clearAllPortalLabels);
};

setup.info = plugin_info; //add the script info data to the function as a property
if (typeof changelog !== 'undefined') setup.info.changelog = changelog;
if(!window.bootPlugins) window.bootPlugins = [];
window.bootPlugins.push(setup);
// if IITC has already booted, immediately run the 'setup' function
if(window.iitcLoaded && typeof setup === 'function') setup();
} // wrapper end
// inject code into site context
var script = document.createElement('script');
var info = {};
if (typeof GM_info !== 'undefined' && GM_info && GM_info.script) info.script = { version: GM_info.script.version, name: GM_info.script.name, description: GM_info.script.description };
script.appendChild(document.createTextNode('('+ wrapper +')('+JSON.stringify(info)+');'));
(document.body || document.head || document.documentElement).appendChild(script);

