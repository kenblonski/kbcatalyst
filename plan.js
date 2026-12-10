// Kettlebell Catalyst · Plans (beta)
// Loaded only for a plan link (?plan=<id>) or a plan saved on this device.
// Talks to the app only through window.KBC and the kbc:* events. All storage lives under kbc_plan_*.
// Delete this file and /plans/ to remove the feature.
(function(){
  "use strict";
  const K = window.KBC; if(!K) return;
  const KEY = "kbc_plan_state";
  const slot = document.getElementById("planSlot"); if(!slot) return;

  // ---------- storage ----------
  const load = () => { try{ return JSON.parse(localStorage.getItem(KEY) || "null"); }catch(e){ return null; } };
  const save = st => { try{ localStorage.setItem(KEY, JSON.stringify(st)); }catch(e){} };
  const clearAll = () => { try{ Object.keys(localStorage).filter(k => k.indexOf("kbc_plan_") === 0).forEach(k => localStorage.removeItem(k)); }catch(e){} };

  // ---------- helpers ----------
  const h = (tag, props, kids) => { const e = document.createElement(tag); if(props) Object.assign(e, props); (kids || []).forEach(k => k != null && e.append(k)); return e; };
  const btn = (text, cls, fn) => h("button", { className: "small" + (cls ? " " + cls : ""), textContent: text, onclick: fn });
  const link = (text, fn) => h("button", { className: "plink", textContent: text, onclick: fn });
  const today = () => { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
  const daysSince = iso => { if(!iso) return 0; const [y, m, d] = iso.split("-").map(Number); return Math.round((new Date(today() + "T12:00") - new Date(y, m - 1, d, 12)) / 864e5); };
  const niceDate = iso => { try{ const [y, m, d] = iso.split("-").map(Number); return new Date(y, m - 1, d).toLocaleDateString(undefined, { month: "short", day: "numeric" }); }catch(e){ return iso; } };
  const fmtMin = s => Math.round(s / 60) + " min";
  const params = new URLSearchParams(location.search);
  const stripUrl = () => { try{ history.replaceState(null, "", location.pathname + location.hash); }catch(e){} };

  const css = `
  #planSlot{margin:0 0 12px}
  #planSlot:not([hidden]) + #guestBar{display:none}
  .pcard{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:14px 14px 12px}
  .pcard h2{font-size:18px;margin:0 0 2px}
  .pcard .psub{color:var(--muted);font-size:14px;margin-bottom:8px}
  .pbar{height:8px;background:var(--line);border-radius:4px;overflow:hidden;margin:6px 0 4px}
  .pbar>i{display:block;height:100%;background:var(--accent2)}
  .pnew{border:1px solid var(--accent2);border-radius:10px;padding:8px 10px;margin:10px 0;font-size:14px}
  .pnew b{color:var(--accent2)}
  .pnew ul{margin:4px 0 4px 18px;padding:0}
  .pask{border:1px solid var(--accent);border-radius:10px;padding:8px 10px;margin:10px 0;font-size:14px}
  .pask .btnrow{margin-top:8px}
  .ptoday{font-size:15px;line-height:1.45;margin:8px 0}
  .ptoday .big{font-size:17px;font-weight:700}
  .pmuted{color:var(--muted);font-size:13px}
  .plinks{display:flex;flex-wrap:wrap;gap:4px 14px;margin-top:10px}
  .plink{background:none;border:0;color:var(--muted);text-decoration:underline;font-size:13px;padding:2px 0;cursor:pointer}
  .pcard .btnrow{display:flex;gap:8px;flex-wrap:wrap}
  .pcard label{display:block;font-size:14px;margin:10px 0 4px}
  .pcard select,.pcheck textarea{font-size:16px}
  .pslim{display:flex;justify-content:space-between;align-items:center;gap:8px;background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:8px 12px;font-size:14px}
  .pcheck{position:fixed;inset:0;background:rgba(0,0,0,.7);display:flex;align-items:flex-end;justify-content:center;z-index:60}
  .pcheck .pcard{width:100%;max-width:640px;border-radius:16px 16px 0 0;padding-bottom:calc(env(safe-area-inset-bottom) + 16px)}
  .pseg{display:flex;flex-wrap:wrap;gap:6px}
  .pseg button{min-width:40px}
  .pseg button.on{background:var(--accent2);color:#0f1115;border-color:var(--accent2)}
  .pcheck textarea{width:100%;min-height:54px;background:var(--bg);color:var(--text);border:1px solid var(--line);border-radius:8px;padding:8px}
  .plog{font-size:14px;margin:8px 0;padding-left:18px}
  .plog li{margin:3px 0}`;
  document.head.append(h("style", { textContent: css }));

  // ---------- plan maths ----------
  let plan = null, st = load(), loadedTag = null, checking = false, afterCool = false;
  const total = () => plan.weeks.length * (plan.sessionsPerWeek || 2);
  const spw = () => plan.sessionsPerWeek || 2;
  const weekOf = i => Math.min(plan.weeks.length - 1, Math.floor(i / spw()));
  const stepKg = () => st.stepKg != null && st.stepKg !== "" ? +st.stepKg : (plan.weightStepKg || 1);
  const oneBell = () => stepKg() === 0;
  const exLabel = e => e.name + " · " + e.reps + (e.perArm ? " per arm" : "");

  // The full session for a session index: what the coach wrote, with the link's round override and the
  // "same bell, more work" version for weeks where the person can't go heavier.
  function cfg(i){
    const w = plan.weeks[weekOf(i)], lvl = +w.weightStep || 0;
    const noW = lvl > 0 && w.ifNoWeight && (oneBell() || (st.weightOk && st.weightOk[lvl] === false));
    const alt = noW ? w.ifNoWeight : {};
    const r0 = +(st.overrides && st.overrides.rounds) || +w.rounds || 6;
    const even = r => Math.max(2, Math.min(20, Math.round(r / 2) * 2));   // the app runs Swings + Strength in even rounds
    return {
      i, week: w.week || weekOf(i) + 1, inWeek: i % spw() + 1,
      interval: +w.intervalSec || 45,
      rounds: even(r0 + (+alt.addRounds || 0)),
      exercises: alt.exercises || w.exercises,
      kg: +st.startKg + (noW ? okBelow(lvl) : lvl) * stepKg(),
      level: lvl, noWeight: !!noW,
      note: alt.note || w.note || ""
    };
  }
  // Highest step the person has said yes to, below this one
  function okBelow(lvl){ let b = 0; for(let l = 1; l < lvl; l++) if(st.weightOk && st.weightOk[l] !== false) b = l; return b; }
  function estSec(c){ const warm = Math.max(1, Math.round(300 / c.interval)) * c.interval; return warm + c.rounds * 2 * c.interval; }
  // What the app needs to run it: a normal Swings + Strength session
  function payload(c, tag){
    const sw = c.exercises.find(e => /swing/i.test(e.id || e.name)) || c.exercises[0];
    const mv = c.exercises.find(e => e !== sw) || c.exercises[1];
    const id = mv.id || (/clean/i.test(mv.name) ? "cpress" : /squat/i.test(mv.name) ? "gsq" : /row/i.test(mv.name) ? "row" : "cpress");
    return {
      s: { program: "ss", int: c.interval, len: 45, ssRounds: c.rounds, ssMove: id, ssSwings: +sw.reps || 15,
           ssMoveReps: +mv.reps || 0, ssBothSides: !!mv.perArm, seed: 1 },
      keepLib: true, tag,
      bar: `${plan.name} · Week ${c.week} · Session ${c.inWeek} of ${spw()} · ${c.kg} kg bell`,
      barBtn: "Free workout instead"
    };
  }
  // Which session runs next (a repeat doesn't move the plan along)
  const nextCfg = () => cfg(st.repeat != null ? st.repeat : st.index);

  function loadSession(){
    const c = nextCfg();
    loadedTag = "plan:" + plan.id + ":" + c.i + ":" + Date.now();
    K.startGuest(payload(c, loadedTag));
  }

  // ---------- screens ----------
  function show(node){ slot.innerHTML = ""; slot.append(node); slot.hidden = false; }

  function startScreen(fromLink){
    const kgs = [4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 28, 32];
    const wSel = h("select", {}, kgs.map(k => h("option", { value: k, textContent: k + " kg" })));
    wSel.value = "12";
    const sSel = h("select", {}, [0, 1, 2, 4].map(k => h("option", { value: k, textContent: k ? k + " kg" : "0 kg (I have one bell)" })));
    sSel.value = String(plan.weightStepKg || 1);
    const w1 = cfg0();
    const card = h("div", { className: "pcard" }, [
      h("h2", { textContent: plan.name }),
      h("div", { className: "psub", textContent: `${plan.weeks.length} weeks · ${spw()} sessions a week · ${total()} sessions` }),
      h("div", { className: "ptoday", textContent: `Week 1: ${w1.rounds} rounds, every ${w1.interval} s. ${w1.exercises.map(exLabel).join(", then ")}. About ${fmtMin(estSec(w1))} with the warm-up.` }),
      h("label", { textContent: "Starting weight: the heaviest bell you can press cleanly 5 times per arm" }), wSel,
      h("div", { className: "pmuted", textContent: "Not sure? Go lighter. You can repeat any session." }),
      h("label", { textContent: "Step up when the plan says to" }), sSel,
      h("div", { className: "pmuted", textContent: "Most gyms and home sets go up 2 or 4 kg at a time. Only one bell? Pick 0 and the plan adds rounds instead of weight." }),
      h("div", { className: "btnrow", style: "margin-top:12px" }, [
        btn("Start plan", "primary", () => {
          const ov = {}; const r = +params.get("rounds"); if(r >= 2 && r <= 20) ov.rounds = r;
          st = { v: 1, planId: plan.id, overrides: ov, startKg: +wSel.value, stepKg: +sSel.value, index: 0, sessions: [], weightOk: {}, started: today() };
          save(st); stripUrl(); K.track && K.track("plan-start", { plan: plan.id }); home(true);
        }),
        btn("Not now", "", () => { stripUrl(); slot.hidden = true; if(!load()) clearAll(); })
      ])
    ]);
    show(card);
  }
  // Week 1 as it would look before anything is saved (for the start screen)
  function cfg0(){ const keep = st; st = { startKg: 12, stepKg: 1, overrides: { rounds: +params.get("rounds") || 0 }, weightOk: {} }; const c = cfg(0); st = keep; return c; }

  function diffLines(c){
    if(c.i === 0 || c.inWeek !== 1) return [];
    const p = cfg(c.i - spw()), out = [];
    if(c.kg !== p.kg) out.push(`Bell: ${p.kg} → ${c.kg} kg`);
    if(c.interval !== p.interval) out.push(`Interval: ${p.interval} s → ${c.interval} s`);
    if(c.rounds !== p.rounds) out.push(`Rounds: ${p.rounds} → ${c.rounds}`);
    c.exercises.forEach((e, k) => { const q = p.exercises[k]; if(q && +q.reps !== +e.reps) out.push(`${e.name}: ${q.reps} → ${e.reps}${e.perArm ? " per arm" : ""}`); });
    return out;
  }

  function home(load_){
    if(!st) return;
    if(st.index >= total() && st.repeat == null && !st.hardAsk){ summary(); return; }
    if(load_ !== false) loadSession();
    const c = nextCfg(), done = Math.min(st.index, total());
    const last = st.sessions[st.sessions.length - 1];
    const kids = [
      h("h2", { textContent: plan.name }),
      h("div", { className: "psub", textContent: `Week ${c.week} · Session ${c.inWeek} of ${spw()}${st.repeat != null ? " · repeat" : ""}` }),
      h("div", { className: "pbar" }, [h("i", { style: `width:${Math.round(done / total() * 100)}%` })]),
      h("div", { className: "pmuted", textContent: `${done} of ${total()} done` })
    ];

    // A tough session: offer to repeat the week (never move past it without asking)
    if(st.hardAsk){
      kids.push(h("div", { className: "pask" }, [
        h("div", { innerHTML: "<b>Last session was a tough one.</b> Repeat this week before moving on?" }),
        h("div", { className: "btnrow" }, [
          btn("Repeat week", "primary", () => { st.index = st.hardAsk.weekStart; st.repeat = null; st.hardAsk = null; save(st); home(); }),
          btn("Continue anyway", "", () => { st.hardAsk = null; save(st); home(); })
        ])
      ]));
      return show(h("div", { className: "pcard" }, kids));
    }
    // Long gap since the last session
    if(last && daysSince(last.date) > 8 && st.gapAck !== last.date && st.repeat == null){
      kids.push(h("div", { className: "pask" }, [
        h("div", { innerHTML: "<b>It's been a while.</b> Repeat your last session?" }),
        h("div", { className: "btnrow" }, [
          btn("Repeat", "primary", () => { st.gapAck = last.date; st.repeat = last.index; save(st); home(); }),
          btn("Continue", "", () => { st.gapAck = last.date; save(st); home(); })
        ])
      ]));
      return show(h("div", { className: "pcard" }, kids));
    }
    // New, heavier bell this week: ask if they can go up; if not, the week adds work instead
    if(c.level > 0 && !oneBell() && !(st.weightOk && c.level in st.weightOk)){
      const heavier = +st.startKg + c.level * stepKg(), now_ = +st.startKg + okBelow(c.level) * stepKg();
      kids.push(h("div", { className: "pask" }, [
        h("div", { innerHTML: `<b>This week calls for a heavier bell: ${heavier} kg.</b> Can you go up from ${now_} kg?` }),
        h("div", { className: "pmuted", textContent: "No heavier bell, or not ready? Stay where you are and the plan adds more work instead." }),
        h("div", { className: "btnrow" }, [
          btn(`Yes, ${heavier} kg`, "primary", () => { st.weightOk = st.weightOk || {}; st.weightOk[c.level] = true; save(st); home(); }),
          btn(`No, stay at ${now_} kg`, "", () => { st.weightOk = st.weightOk || {}; st.weightOk[c.level] = false; save(st); home(); })
        ])
      ]));
      return show(h("div", { className: "pcard" }, kids));
    }

    // What's new (first session of a week)
    if(c.inWeek === 1 && st.repeat == null){
      const lines = diffLines(c);
      kids.push(h("div", { className: "pnew" }, [
        h("b", { textContent: c.i === 0 ? "Week 1" : "What's new this week" }),
        lines.length ? h("ul", {}, lines.map(t => h("li", { textContent: t }))) : null,
        c.note ? h("div", { textContent: c.note }) : null
      ]));
    } else if(c.inWeek > 1 && st.repeat == null){
      kids.push(h("div", { className: "pmuted", style: "margin-top:8px", textContent: "Same as last time. Aim for smoother reps." }));
    } else if(st.repeat != null){
      kids.push(h("div", { className: "pmuted", style: "margin-top:8px", textContent: "Repeating a session. It won't move the plan along." }));
    }

    kids.push(h("div", { className: "ptoday" }, [
      h("div", { className: "big", textContent: `Today: ${c.kg} kg bell` }),
      h("div", { textContent: `${c.rounds} rounds · every ${c.interval} s · about ${fmtMin(K.guestTag() === loadedTag ? K.totalSec() : estSec(c))} with the warm-up` }),
      h("div", { textContent: c.exercises.map(exLabel).join("  →  ") }),
      h("div", { className: "pmuted", textContent: c.exercises.some(e => e.perArm) ? "Per-arm reps: do both arms inside the same interval." : "" })
    ]));
    if(last) kids.push(h("div", { className: "pmuted", textContent: `Last session (${niceDate(last.date)}): ${last.completedAllRounds ? "all rounds ✓" : "didn't finish all rounds"}${last.effort ? " · effort " + last.effort + "/10" : ""}` }));

    kids.push(h("div", { className: "btnrow", style: "margin-top:10px" }, [
      btn("Start workout", "primary", () => { if(K.guestTag() !== loadedTag) loadSession(); K.start(); })
    ]));
    const links = [];
    if(last && st.repeat == null) links.push(link("Repeat last session", () => { st.repeat = last.index; save(st); home(); }));
    if(st.repeat != null) links.push(link("Back to the next session", () => { st.repeat = null; save(st); home(); }));
    links.push(link("Free workout instead", () => K.endGuest(false)));
    links.push(link("Leave plan", leaveAsk));
    kids.push(h("div", { className: "plinks" }, links));
    show(h("div", { className: "pcard" }, kids));
  }

  function slim(){
    const c = nextCfg();
    show(h("div", { className: "pslim" }, [
      h("span", { textContent: `${plan.name}: week ${c.week}, session ${c.inWeek} is waiting.` }),
      btn("Back to plan", "", () => home())
    ]));
  }

  function leaveAsk(){
    show(h("div", { className: "pcard" }, [
      h("h2", { textContent: "Leave the plan?" }),
      h("div", { className: "psub", textContent: "This clears your plan progress on this device. Your chain and your own workouts aren't touched." }),
      h("div", { className: "btnrow" }, [
        btn("Leave plan", "primary", () => { clearAll(); st = null; stripUrl(); K.track && K.track("plan-leave"); if(K.guestTag()) K.endGuest(false); slot.innerHTML = ""; slot.hidden = true; }),
        btn("Cancel", "", () => home(false))
      ])
    ]));
  }

  // ---------- check-in after a plan session ----------
  function checkIn(finished, tag){
    if(checking) return; checking = true;
    const i = +tag.split(":")[2], c = cfg(i), isRepeat = st.repeat != null;
    let all = finished ? true : null, eff = 0;
    const box = h("div", { className: "pcheck" });
    const yes = btn("Yes", finished ? "on" : "", () => { all = true; yes.classList.add("on"); no.classList.remove("on"); err.textContent = ""; });
    const no = btn("No", finished ? "" : "", () => { all = false; no.classList.add("on"); yes.classList.remove("on"); err.textContent = ""; });
    const effs = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => btn(String(n), "", e => { eff = n; effs.forEach(b => b.classList.remove("on")); e.target.classList.add("on"); }));
    const pain = h("textarea", { placeholder: "Anything sore or painful? (optional)" });
    const err = h("div", { className: "pmuted", style: "color:var(--warn)" });
    const close = () => { box.remove(); checking = false; };
    const rows = [
      h("h2", { textContent: finished ? "Nice work. Quick check-in" : "Stopped early. Quick check-in" }),
      h("div", { className: "psub", textContent: `Week ${c.week} · Session ${c.inWeek} · ${c.kg} kg` }),
      h("label", { textContent: "Finished all rounds?" }), h("div", { className: "pseg pyn" }, [yes, no]),
      h("label", { textContent: "Effort (1 easy, 10 all-out)" }), h("div", { className: "pseg" }, effs),
      h("label", { textContent: "Any pain?" }), pain, err,
      h("div", { className: "btnrow", style: "margin-top:12px" }, [
        btn("Save", "primary", () => {
          if(all == null){ err.textContent = "Tap Yes or No for the first question."; return; }
          st.sessions.push({ index: i, date: today(), completedAllRounds: all, effort: eff || null, pain: pain.value.trim(), repeat: isRepeat });
          if(isRepeat) st.repeat = null; else if(i === st.index) st.index++;
          if(!all || eff >= 9) st.hardAsk = { weekStart: weekOf(i) * spw() };
          save(st); K.track && K.track("plan-session", { week: c.week, done: all ? "all" : "partial" });
          after(finished);
        }),
        finished ? null : btn("Don't log it", "", () => { close(); home(); })
      ])
    ];
    box.append(h("div", { className: "pcard" }, rows));
    document.body.append(box);

    function after(fin){
      box.innerHTML = "";
      const doneAll = st.index >= total() && st.repeat == null;
      const n = doneAll ? null : nextCfg();
      const nextTxt = doneAll ? "That's the whole plan. Your summary is ready." : st.hardAsk ? "Saved. Next time you'll be asked whether to repeat this week." : `Saved. Next up: week ${n.week}, session ${n.inWeek}.`;
      const kids = [h("h2", { textContent: "Saved ✓" }), h("div", { className: "psub", textContent: nextTxt }), h("div", { className: "btnrow" }, [
        fin ? btn(`Cool-down (${K.coolMinutes()} min)`, "", () => { close(); slot.hidden = true; afterCool = true; K.cooldown(); }) : null,
        btn(doneAll ? "See summary" : "Done", "primary", () => { close(); home(); })
      ])];
      box.append(h("div", { className: "pcard" }, kids));
    }
  }

  // ---------- end of plan ----------
  function summaryText(){
    const lines = [`Kettlebell Catalyst · ${plan.name}`, oneBell() ? `One bell: ${st.startKg} kg (more rounds instead of more weight)` : `Starting bell: ${st.startKg} kg · Finishing bell: ${finishKg()} kg`, ""];
    st.sessions.forEach((s, n) => { const c = cfg(s.index);
      lines.push(`${n + 1}. ${niceDate(s.date)} · Week ${c.week}, session ${c.inWeek}${s.repeat ? " (repeat)" : ""} · ${s.completedAllRounds ? "all rounds ✓" : "didn't finish all rounds"}${s.effort ? " · effort " + s.effort + "/10" : ""}${s.pain ? " · pain: " + s.pain : ""}`); });
    lines.push("", "kbcatalyst.ca");
    return lines.join("\n");
  }
  function finishKg(){ let lvl = 0; plan.weeks.forEach(w => { const l = +w.weightStep || 0; if(l > lvl && st.weightOk && st.weightOk[l] !== false) lvl = l; }); return +st.startKg + lvl * stepKg(); }
  function summary(){
    if(K.guestTag() && !K.busy()) K.endGuest(false);
    const msg = h("div", { className: "pmuted" });
    const nextKg = finishKg() + (finishKg() === +st.startKg ? stepKg() : 0);
    show(h("div", { className: "pcard" }, [
      h("h2", { textContent: `${plan.name}: done 💪` }),
      h("div", { className: "psub", textContent: `${st.sessions.length} sessions · ` + (oneBell() ? `one ${st.startKg} kg bell` : `${st.startKg} kg → ${finishKg()} kg`) }),
      h("ol", { className: "plog" }, st.sessions.map(s => { const c = cfg(s.index);
        return h("li", { textContent: `${niceDate(s.date)} · W${c.week} S${c.inWeek}${s.repeat ? " (repeat)" : ""} · ${s.completedAllRounds ? "all rounds ✓" : "not all rounds"}${s.effort ? " · " + s.effort + "/10" : ""}${s.pain ? " · " + s.pain : ""}` }); })),
      h("div", { className: "btnrow" }, [
        btn("Send to coach", "primary", async () => {
          const text = summaryText();
          try{ if(navigator.share){ await navigator.share({ title: plan.name + " summary", text }); return; } }catch(e){ if(e && e.name === "AbortError") return; }
          try{ await navigator.clipboard.writeText(text); msg.textContent = "Copied. Paste it into a message or email."; }
          catch(e){ msg.textContent = "Couldn't copy automatically. Here it is:\n" + text; msg.style.whiteSpace = "pre-wrap"; }
        })
      ]), msg,
      h("div", { className: "btnrow", style: "margin-top:10px" }, [
        btn(`Repeat plan at ${nextKg} kg`, "", () => { st = { v: 1, planId: plan.id, overrides: st.overrides, startKg: nextKg, stepKg: st.stepKg, index: 0, sessions: [], weightOk: {}, started: today(), past: (st.past || []).concat([{ startKg: st.startKg, sessions: st.sessions }]) }; save(st); home(); }),
        btn("Leave plan", "", leaveAsk)
      ])
    ]));
  }

  // ---------- events from the app ----------
  const ours = d => d && d.tag && d.tag === loadedTag && st;
  window.addEventListener("kbc:finish", e => { if(ours(e.detail)){ const t = loadedTag; loadedTag = "done:" + t; checkIn(true, t); } });
  window.addEventListener("kbc:stop", e => { if(ours(e.detail)){ const t = loadedTag; setTimeout(() => checkIn(false, t), 0); } });
  window.addEventListener("kbc:cooldownfinish", () => { if(afterCool && st && plan){ afterCool = false; setTimeout(() => home(false), 0); } });
  window.addEventListener("kbc:guestend", () => { if(st && plan && !checking) slim(); });

  // ---------- start ----------
  const linkId = (params.get("plan") || "").toLowerCase();
  const id = (st && st.planId) || linkId;
  if(!/^[a-z0-9-]{1,40}$/.test(id)){ return; }
  fetch("plans/" + id + ".json", { cache: "no-cache" }).then(r => { if(!r.ok) throw new Error(r.status); return r.json(); }).then(p => {
    plan = p;
    if(!plan.weeks || !plan.weeks.length) throw new Error("empty plan");
    if(st && st.planId === plan.id){ if(linkId) stripUrl(); home(); }
    else startScreen(true);
  }).catch(() => {
    show(h("div", { className: "pslim" }, [h("span", { textContent: "Couldn't load the plan. Check your connection and reload." })]));
  });
})();
