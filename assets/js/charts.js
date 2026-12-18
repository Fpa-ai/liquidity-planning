/* ==========================================================================
   FPA AI — Liquidity Planning · Chart.js wrappers (theme aware)
   ========================================================================== */
(function (root) {
  'use strict';
  var Charts = root.TQLCharts = {};
  var registry = {};
  var money = function (v) { return '$' + Math.round(v / 1e6 * 10) / 10 + 'M'; };
  Charts.setMoney = function (fn) { money = fn; };

  function cssVar(name, fallback) {
    var v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return v || fallback;
  }

  function tokens() {
    return {
      text: cssVar('--text', '#182335'),
      muted: cssVar('--muted', '#718096'),
      grid: cssVar('--chart-grid', '#EDF1F7'),
      tick: cssVar('--chart-tick', '#8494AB'),
      card: cssVar('--card', '#FFFFFF')
    };
  }

  function baseOptions() {
    var t = tokens();
    return {
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 420, easing: 'easeOutQuart' },
      interaction: { mode: 'index', intersect: false },
      layout: { padding: { top: 6, right: 6, bottom: 0, left: 2 } },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: t.text,
          titleColor: '#fff',
          bodyColor: 'rgba(255,255,255,.9)',
          borderColor: 'rgba(255,255,255,.14)',
          borderWidth: 1,
          padding: 10,
          cornerRadius: 8,
          titleFont: { size: 11, weight: '600' },
          bodyFont: { size: 11.5 },
          displayColors: true,
          boxPadding: 3
        }
      },
      scales: {
        x: {
          grid: { display: false },
          border: { color: t.grid },
          ticks: { color: t.tick, font: { size: 10.5, family: 'Inter' }, maxRotation: 0, autoSkip: true, maxTicksLimit: 10 }
        },
        y: {
          grid: { color: t.grid, drawBorder: false },
          border: { display: false },
          ticks: {
            color: t.tick,
            font: { size: 10.5, family: 'Inter' },
            padding: 6,
            callback: function (v) { return money(v); }
          }
        }
      }
    };
  }

  Charts.create = function (id, config) {
    var el = document.getElementById(id);
    if (!el) return null;
    if (registry[id]) { registry[id].destroy(); delete registry[id]; }
    var cfg = Object.assign({}, config);
    var opt = baseOptions();
    if (config.options) deepMerge(opt, config.options);
    cfg.options = opt;
    var chart = new Chart(el.getContext('2d'), cfg);
    registry[id] = chart;
    return chart;
  };

  function deepMerge(target, src) {
    Object.keys(src).forEach(function (k) {
      var v = src[k];
      if (v && typeof v === 'object' && !Array.isArray(v) && target[k] && typeof target[k] === 'object') {
        deepMerge(target[k], v);
      } else target[k] = v;
    });
    return target;
  }

  Charts.rerenderAll = function () {
    if (root.TQLApp && root.TQLApp.renderAll) root.TQLApp.renderAll();
  };

  /* Shades x-index regions where liquidity is below the threshold. */
  Charts.breachBands = {
    id: 'breachBands',
    beforeDatasetsDraw: function (chart, args, opts) {
      var bands = opts && opts.bands;
      if (!bands || !bands.length) return;
      var ctx = chart.ctx, area = chart.chartArea, x = chart.scales.x;
      ctx.save();
      bands.forEach(function (b) {
        var x1 = x.getPixelForTick(b.from);
        var x2 = x.getPixelForTick(b.to);
        var w = Math.max(1, x2 - x1);
        ctx.fillStyle = 'rgba(227, 77, 89, .055)';
        ctx.fillRect(x1 - w / 2, area.top, w, area.bottom - area.top);
      });
      ctx.restore();
    }
  };

  /* Draws the minimum-cash threshold as a dashed horizontal line. */
  Charts.thresholdLine = {
    id: 'thresholdLine',
    afterDatasetsDraw: function (chart, args, opts) {
      if (!opts || opts.value === undefined) return;
      var y = chart.scales.y.getPixelForValue(opts.value);
      var ctx = chart.ctx, area = chart.chartArea;
      ctx.save();
      ctx.strokeStyle = opts.color || '#E34D59';
      ctx.lineWidth = 1.1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(area.left, y);
      ctx.lineTo(area.right, y);
      ctx.stroke();
      ctx.setLineDash([]);
      if (opts.label) {
        ctx.fillStyle = opts.color || '#E34D59';
        ctx.font = '600 10px Inter';
        ctx.textAlign = 'right';
        ctx.fillText(opts.label, area.right - 4, y - 6);
      }
      ctx.restore();
    }
  };

  Charts.register = function () {
    if (window.Chart) {
      Chart.register(Charts.breachBands);
      Chart.register(Charts.thresholdLine);
    }
  };

  Charts.isDark = function () {
    return document.documentElement.getAttribute('data-theme') === 'dark';
  };

  root.TQLCharts = Charts;
})(window);
