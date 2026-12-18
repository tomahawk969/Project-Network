/* Scenario ticket, beginner curriculum, progressive hints, resolution summary — window.NetSim.hintsPanel */
window.NetSim = window.NetSim || {};
(function (NS) {
  const I = NS.icons;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const T = (k, v) => NS.i18n.t(k, v);

  function create(root, api) {
    root.addEventListener('click', (e) => {
      const h = e.target.closest('[data-hint]'); if (h) api.onHint(+h.dataset.hint);
      const sl = e.target.closest('[data-start-lesson]'); if (sl && api.onStartLesson) api.onStartLesson(sl.dataset.startLesson);
      const nl = e.target.closest('#hp-next-lesson'); if (nl && api.onNextLesson) api.onNextLesson(nl.dataset.next);
      if (e.target.closest('#hp-start-faults') && api.onStartFaults) api.onStartFaults();
      if (e.target.closest('#hp-toggle-mode') && api.onToggleMode) api.onToggleMode();
      if (e.target.closest('#hp-next')) api.onNext();
    });

    function renderHintsList(hintsArr, titles, hintsUsed) {
      let h = '<div class="hints">';
      for (let i = 0; i < 3; i++) {
        const open = hintsUsed > i, canOpen = hintsUsed === i;
        h += '<div class="hintrow"><button class="btn sm" data-hint="' + (i + 1) + '"' + (canOpen ? '' : ' disabled') + '>' + I.svg('bulb', 13) + ' ' + esc(T('hintBtn', { n: i + 1 })) + '</button><div class="hintbox' + (open ? '' : ' locked') + '">' + (open ? '<b>' + esc(titles[i]) + ':</b> ' + esc(hintsArr[i]) : (canOpen ? esc(T('clickReveal', { t: titles[i] })) : esc(T('lockedHint')))) + '</div></div>';
      }
      h += '</div>';
      return h;
    }

    function renderProgressFooter(v) {
      let h = '';
      if (v.lessonsTotal) {
        h += '<div class="kv" style="margin-top:8px;color:var(--dim)">' + esc(T('lessonsMasteredBottom')) + ' <b style="color:var(--sky)">' + (v.lessonsSolved || 0) + ' / ' + v.lessonsTotal + '</b></div>';
      }
      h += '<div class="kv" style="margin-top:4px;color:var(--dim)">' + esc(T('masteredBottom')) + ' <b style="color:var(--ok)">' + v.solved + ' / ' + v.total + '</b></div>';
      return h;
    }

    function render(v) {
      const ls = v.lesson;
      const sc = v.scenario;
      const titles = T('hintTitles');

      if (ls) {
        const lt = NS.i18n.lessonText(ls);
        let h = '<div class="ticket"><h3>' + I.svg('bulb', 16) + ' ' + esc(T('lessonPrefix', { n: ls.number })) + ' · ' + esc(lt.ticketTitle) + ' <span class="pill info">' + esc(ls.layerBadge) + '</span>' +
          (v.resolved ? ' <span class="pill ok">' + esc(T('badgeCompleted')) + '</span>' : ' <span class="pill warn">' + esc(T('badgeLesson')) + '</span>') + '</h3><p>' + esc(lt.ticketDescription) + '</p></div>';
        if (v.resolved) {
          h += '<div class="resolved"><h3>' + I.svg('check', 18) + ' ' + esc(T('lessonCompletedTitle')) + '</h3><dl style="margin:0"><dt>' + esc(T('lblWhatYouLearned')) + '</dt><dd>' + esc(lt.summary.learned) + '</dd><dt>' + esc(T('lblNextStep')) + '</dt><dd>' + esc(lt.summary.takeaway) + '</dd><dt>' + esc(T('lblVerify')) + '</dt><dd>' + esc(T('hintsUsedTxt', { u: v.hintsUsed })) + '</dd></dl>' +
            '<div style="margin-top:8px">' +
            (ls.nextId
              ? '<button class="btn primary" id="hp-next-lesson" data-next="' + esc(ls.nextId) + '">' + I.svg('zap', 14) + ' ' + esc(T('btnNextLesson')) + '</button>'
              : '<button class="btn primary" id="hp-start-faults">' + I.svg('zap', 14) + ' ' + esc(T('btnStartFaults')) + '</button>') +
            '</div></div>';
        } else {
          if (v.partial && v.verifyMessage) h += '<div class="partial">' + I.svg('alert', 14) + ' <b>' + esc(T('partialProgress')) + '</b> ' + esc(v.verifyMessage) + '</div>';
          else if (v.verifyMessage) h += '<div class="partial" style="border-color:var(--line2);background:var(--surface2)">' + I.svg('bulb', 14) + ' ' + esc(v.verifyMessage) + '</div>';
          h += renderHintsList(lt.hints, titles, v.hintsUsed);
        }
        h += renderProgressFooter(v);
        root.innerHTML = h;
        return;
      }

      if (!sc) {
        const doneSet = new Set(v.solvedLessons || []);
        const listHtml = (v.lessonsList || []).map((item) => {
          const lt = NS.i18n.lessonText(item);
          const isDone = doneSet.has(item.id);
          return '<button class="lesson-item' + (isDone ? ' done' : '') + '" data-start-lesson="' + esc(item.id) + '">' +
            '<span class="ls-num">' + item.number + '.</span>' +
            '<span class="ls-name">' + esc(lt.title) + '</span>' +
            '<span class="ls-badge">' + (isDone ? I.svg('check', 13) + ' ' + esc(T('badgeCompleted')) : esc(item.layerBadge)) + '</span>' +
            '</button>';
        }).join('');
        const isBeg = v.uiMode === 'beginner';
        const modeBanner = '<div class="mode-banner' + (isBeg ? ' beg' : '') + '">' +
          '<span class="mb-txt">' + I.svg(isBeg ? 'book' : 'sliders', 14) + ' <span>' + esc(T(isBeg ? 'modeBeginnerBanner' : 'modeFullBanner')) + '</span></span>' +
          '<button class="btn sm" id="hp-toggle-mode">' + esc(T(isBeg ? 'btnSwitchFull' : 'btnSwitchBeginner')) + '</button>' +
          '</div>';
        root.innerHTML = modeBanner +
          (listHtml ? '<div class="lesson-box"><h4>' + I.svg('bulb', 15) + ' ' + esc(T('healthyLessonsTitle')) + '</h4><p>' + esc(T('healthyLessonsDesc')) + '</p><div class="lesson-list">' + listHtml + '</div></div>' : '') +
          '<div class="ticket"><h3>' + I.svg('check', 16) + ' ' + esc(T('healthyTitle')) + ' <span class="pill ok">' + esc(T('healthyBadge')) + '</span></h3><p>' + esc(T('healthyDesc')) + '</p></div>' +
          renderProgressFooter(v);
        return;
      }

      const st = NS.i18n.scenarioText(sc);
      let h = '<div class="ticket"><h3>' + I.svg('alert', 16) + ' ' + esc(T('ticketPrefix', { n: sc.number })) + ' · ' + esc(st.ticketTitle) + ' <span class="pill warn">' + esc(sc.layerBadge) + '</span>' +
        (v.resolved ? ' <span class="pill ok">' + esc(T('badgeResolved')) + '</span>' : ' <span class="pill bad">' + esc(T('badgeFault')) + '</span>') + '</h3><p>' + esc(st.ticketDescription) + '</p></div>';
      if (v.resolved) {
        h += '<div class="resolved"><h3>' + I.svg('check', 18) + ' ' + esc(T('resolvedTitle')) + '</h3><dl style="margin:0"><dt>' + esc(T('lblScenario')) + '</dt><dd>' + esc(st.title) + ' (' + esc(sc.layerBadge) + ')</dd><dt>' + esc(T('lblRootCause')) + '</dt><dd>' + esc(st.summary.rootCause) + '</dd><dt>' + esc(T('lblFix')) + '</dt><dd>' + esc(st.summary.fix) + '</dd><dt>' + esc(T('lblVerify')) + '</dt><dd>' + esc(T('hintsUsedTxt', { u: v.hintsUsed })) + '</dd></dl>' +
          '<div style="margin-top:8px"><button class="btn primary" id="hp-next">' + I.svg('zap', 14) + ' ' + esc(T('btnNextFault')) + '</button></div></div>';
      } else {
        if (v.partial) h += '<div class="partial">' + I.svg('alert', 14) + ' <b>' + esc(T('partialProgress')) + '</b> ' + esc(v.partial) + '</div>';
        h += renderHintsList(st.hints, titles, v.hintsUsed);
      }
      h += renderProgressFooter(v);
      root.innerHTML = h;
    }
    return { render };
  }
  NS.hintsPanel = { create };
})(window.NetSim);
