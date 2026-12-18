/* ==========================================================================
   FPA AI — Liquidity Planning · deterministic copilot
   Answers are computed from TQLCalc — no external model or bank connection.
   ========================================================================== */
(function (root) {
  'use strict';
  var App = root.TQLApp;
  var D = root.TQLData;
  var C = root.TQLCalc;
  var q = App.q;
  var mounted = false;

  var SUGGESTIONS = [
    'How much liquidity do we have?',
    'Will we cover payroll next month?',
    'When is our next shortage?',
    'Which week has the lowest cash?',
    'What if collections slip 15 days?',
    'How much funding do we need?'
  ];

  function S() { return C.summary(App.state.entityId, App.state.assumptions); }
  function money(v) { return App.money(v); }

  /* -------------------------------------------------------------- intents -- */
  function answer(text) {
    var t = (text || '').toLowerCase();
    var s = S();
    var m = s.model;

    if (/delay|slip|late|delayed/.test(t) || (/collections/.test(t) && /\d+\s*(day|days)/.test(t))) {
      var days = parseInt((t.match(/(\d+)\s*(day|days)/) || [])[1] || 15, 10);
      var r = C.simulate({ delayDays: days }, App.state.entityId, App.state.assumptions);
      return {
        head: 'If customer collections slip by ' + days + ' days',
        body: '<ul class="ans-list">' +
          '<li>Lowest projected cash moves from <b>' + money(r.base.lowest.closing) + '</b> to <b>' + money(r.scenario.lowest.closing) + '</b>.</li>' +
          '<li>Ending cash in week 13: <b>' + money(r.scenario.ending) + '</b> (was ' + money(r.base.ending) + ').</li>' +
          '<li>Funding requirement rises by <b>' + money(Math.max(0, r.deltaFunding)) + '</b> to <b>' + money(r.scenario.requiredFunding) + '</b>.</li></ul>',
        action: 'Try the same stress in the What-if simulator, then confirm payment dates with the largest overdue accounts.'
      };
    }

    if (/payroll|salary|wages/.test(t)) {
      return {
        head: 'Next payroll: ' + money(s.payrollWeekly) + ' on ' + D.fmtDate(s.payrollDate),
        body: '<ul class="ans-list">' +
          '<li>Available cash today: <b>' + money(s.cash) + '</b>.</li>' +
          '<li>Cash after the next payroll week: <b>' + money(m.weeks[1].closing) + '</b>.</li>' +
          '<li>Payroll is <b>' + (m.weeks[1].closing >= s.minCash ? 'covered' : 'not covered') + '</b> against the ' + money(s.minCash) + ' floor.</li></ul>',
        action: 'Stage the payroll from the operating account and confirm the funding date with HR.'
      };
    }

    if (/shortage|shortfall|breach|below/.test(t)) {
      if (!s.firstBreach) {
        return {
          head: 'No shortage inside the 13-week horizon',
          body: 'Every week closes above the ' + money(s.minCash) + ' policy floor. Lowest point: <b>' + money(s.lowest) + '</b> in ' + s.lowestWeek + '.',
          action: 'Keep monitoring the collections and payroll weeks flagged in Risk & Alerts.'
        };
      }
      return {
        head: 'Next projected shortage: ' + D.fmtDate(s.firstBreach.end),
        body: '<ul class="ans-list">' +
          '<li>Cash falls below the floor in <b>' + s.firstBreach.label + '</b> and stays under it for ' + s.breachCount + ' week' + (s.breachCount === 1 ? '' : 's') + '.</li>' +
          '<li>Shortfall at the lowest point: <b>' + money(s.minCash - s.lowest) + '</b>.</li>' +
          '<li>Total funding required to stay above the floor: <b>' + money(s.requiredFunding) + '</b>.</li></ul>',
        action: 'Pre-draw the revolving facility or accelerate collections before that week.'
      };
    }

    if (/lowest|minimum|weakest/.test(t)) {
      return {
        head: 'Lowest week: ' + s.lowestWeek + ' ending ' + s.lowestLabel,
        body: '<ul class="ans-list">' +
          '<li>Projected closing cash: <b>' + money(s.lowest) + '</b>.</li>' +
          '<li>Policy floor: <b>' + money(s.minCash) + '</b> (gap ' + money(s.minCash - s.lowest) + ').</li>' +
          '<li>Week 13 ends at <b>' + money(s.ending) + '</b>.</li></ul>',
        action: 'Open the 13-week forecast to see the inflow and outflow drivers of that week.'
      };
    }

    if (/funding|finance|financing|additional|need/.test(t)) {
      return {
        head: 'Funding requirement: ' + money(s.requiredFunding),
        body: '<ul class="ans-list">' +
          '<li>That is the amount needed to keep every week above the ' + money(s.minCash) + ' floor.</li>' +
          '<li>Undrawn facilities available: <b>' + money(s.undrawn) + '</b>, so the gap is <b>' + money(Math.max(0, s.requiredFunding - s.undrawn)) + '</b>.</li>' +
          '<li>Adding ' + money(s.requiredFunding) + ' of financing in week 1 removes the breach.</li></ul>',
        action: 'Use the simulator: set Additional financing to ' + money(s.requiredFunding) + ' and apply the scenario.'
      };
    }

    if (/improve|recommend|action|help|fix/.test(t)) {
      return {
        head: 'Highest-impact actions for this position',
        body: '<ul class="ans-list">' +
          '<li>Accelerate collections: a 10-day slip on the top five customers costs about <b>' + money(m.totals.collections * 0.06) + '</b> of receipts in the first four weeks.</li>' +
          '<li>Pre-draw <b>' + money(s.requiredFunding) + '</b> of the revolving facility before ' + (s.firstBreach ? s.firstBreach.label : 'the next low week') + '.</li>' +
          '<li>Move the largest supplier settlement by one cycle to avoid the payroll collision.</li></ul>',
        action: 'Apply these as a scenario in the forecast view to see the impact on the closing curve.'
      };
    }

    if (/coverage|lcr|ratio/.test(t)) {
      var k = C.kpis(App.state.entityId, App.state.assumptions);
      return {
        head: 'Liquidity coverage ratio: ' + k.lcr.toFixed(2) + 'x',
        body: 'Available liquidity of <b>' + money(k.liquidity) + '</b> divided by expected net outflows over the next 30 days.',
        action: 'Ratios above 1.0x cover the next 30 days; the 13-week horizon is where the gap appears.'
      };
    }

    if (/facility|facilities|undrawn|credit|headroom/.test(t)) {
      return {
        head: 'Undrawn facilities: ' + money(s.undrawn),
        body: '<ul class="ans-list">' +
          '<li>Total available liquidity: <b>' + money(s.liquidity) + '</b>.</li>' +
          '<li>Headroom above the policy floor: <b>' + money(s.headroom) + '</b>.</li></ul>',
        action: 'Hold this as contingency and review covenant headroom before drawing.'
      };
    }

    if (/runway|how long|last/.test(t)) {
      return {
        head: 'Cash runway: ' + (s.runway === null ? 'beyond 90 days' : s.runway + ' days'),
        body: 'Time until projected cash first falls below the ' + money(s.minCash) + ' policy floor.',
        action: 'Extend the runway by accelerating collections or deferring the largest supplier settlement.'
      };
    }

    if (/liquidity|cash|available|balance|much/.test(t)) {
      return {
        head: 'Total available liquidity: ' + money(s.liquidity),
        body: '<ul class="ans-list">' +
          '<li>Available cash: <b>' + money(s.cash) + '</b>.</li>' +
          '<li>Undrawn credit facilities: <b>' + money(s.undrawn) + '</b>.</li>' +
          '<li>Headroom above the floor: <b>' + money(s.headroom) + '</b>.</li>' +
          '<li>Status: <b>' + s.status + '</b>; runway ' + (s.runway === null ? 'beyond 90 days' : s.runway + ' days') + '.</li></ul>',
        action: 'Ask about the next shortage, the lowest week or the funding requirement.'
      };
    }

    return {
      head: 'I can answer liquidity questions from this dataset',
      body: 'Try: current liquidity, next shortage, lowest week, payroll coverage, a collections delay, or the funding requirement.',
      action: 'Suggested: “What happens if collections are delayed by 15 days?”'
    };
  }

  /* ------------------------------------------------------------------ UI -- */
  var history = [];

  function bubble(role, content) {
    return '<div class="msg ' + role + '"><div class="bubble">' + content + '</div></div>';
  }

  function scrollBottom() {
    var b = q('cpBody');
    if (b) b.scrollTop = b.scrollHeight;
  }

  function addUser(text) {
    history.push({ role: 'user', html: text });
    App.html('cpBody', App.q('cpBody').innerHTML + bubble('user', text));
    scrollBottom();
  }

  function addBot(a) {
    var content = '<div class="ans-head">' + a.head + '</div>' + a.body +
      '<div class="ans-action">' + a.action + '</div>';
    history.push({ role: 'bot', html: content });
    var typing = q('cpTyping');
    if (typing) typing.remove();
    App.html('cpBody', App.q('cpBody').innerHTML + bubble('bot', content));
    scrollBottom();
  }

  function welcome() {
    var s = S();
    addBot({
      head: 'Liquidity assistant for SAPBDC Consulting LLC',
      body: 'Available liquidity is <b>' + money(s.liquidity) + '</b> (' + money(s.cash) + ' cash + ' +
        money(s.undrawn) + ' undrawn). Lowest projected week is <b>' + s.lowestWeek + '</b> at <b>' + money(s.lowest) + '</b>.',
      action: 'Ask about payroll, the next shortage, a collections delay or the funding requirement.'
    });
  }

  function open() {
    q('copilot').classList.remove('hide');
    q('copilotFab').classList.add('hide');
    if (!history.length) welcome();
    setTimeout(function () { var i = q('cpInput'); if (i) i.focus(); }, 120);
  }

  function close() {
    q('copilot').classList.add('hide');
    q('copilotFab').classList.remove('hide');
  }

  function toggle() {
    if (q('copilot').classList.contains('hide')) open(); else close();
  }

  function ask(text) {
    if (!text || !String(text).trim()) return;
    open();
    addUser(App.q('cpInput') ? String(text).replace(/</g, '&lt;') : String(text));
    var typingId = 'cpTyping';
    App.html('cpBody', App.q('cpBody').innerHTML +
      '<div class="msg bot" id="' + typingId + '"><div class="bubble"><span class="typing"><i></i><i></i><i></i></span></div></div>');
    scrollBottom();
    var a = answer(String(text));
    setTimeout(function () { addBot(a); }, 480);
  }

  function mount() {
    if (mounted) return;
    mounted = true;

    q('copilotFab').innerHTML = App.icon('sparkles') + '<span>FPA-AI Bot</span><span class="fab-kbd">⌘J</span>';
    q('cpMark').innerHTML = App.icon('sparkles');
    q('cpClose').innerHTML = App.icon('x');
    q('cpNew').innerHTML = App.icon('rotate-ccw');
    q('cpSend').innerHTML = App.icon('arrow-up');
    App.refreshIcons();

    q('copilotFab').addEventListener('click', open);
    q('cpClose').addEventListener('click', close);
    q('cpNew').addEventListener('click', function () {
      history = [];
      App.html('cpBody', '');
      welcome();
      App.toast('New conversation started', '');
    });

    App.html('cpSuggest', SUGGESTIONS.map(function (s) {
      return '<button class="chip" data-suggest="' + s + '">' + s + '</button>';
    }).join(''));
    q('cpSuggest').addEventListener('click', function (e) {
      var b = e.target.closest('[data-suggest]');
      if (b) ask(b.dataset.suggest);
    });

    q('cpForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var input = q('cpInput');
      var v = input.value;
      input.value = '';
      ask(v);
    });
  }

  root.TQLCopilot = { mount: mount, open: open, close: close, toggle: toggle, ask: ask };

  /* --------------------------------------------------------------- boot -- */
  root.TQLCharts.register();
  App.initDashboard();
  App.initForecast();
  App.initRisk();
  App.boot();
})(window);
