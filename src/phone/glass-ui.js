// Gym controls on each workout page (Start gym / Finish gym and the gym clock), and the Glasses section in
// Settings.
//
// Port note: the original's Settings section created read-only tokens for the separate glasses app.
// Workout Glass draws on the glasses itself, so that section now explains the glasses controls instead.
import { todayISO } from './util.js';

export function glassControls(publisher, stopAll, afterStart = () => {}) {
  // Own one node, callback and clock for this app runtime; routes only move the node.
  const host = document.createElement('section');
  host.id = 'glass-session'; host.className = 'glass-session'; host.setAttribute('aria-label', 'Gym session');
  host.innerHTML = `<div class="gym-actions"><button class="btn btn-small" id="gym-start">Start gym</button><button class="btn btn-small btn-ghost" id="gym-finish">Finish gym</button>
    <span class="small" id="gym-time"></span></div><p class="small muted" id="glass-status" role="status"></p>`;
  const paint = () => {
    if (!host.isConnected) return;
    host.hidden = host.parentElement.dataset.workoutDate !== todayISO();
    if (host.hidden) return;
    const gym = publisher.gymToday;
    host.querySelector('#gym-start').disabled = !!(gym && gym.finishedAt === null);
    host.querySelector('#gym-finish').disabled = !gym || gym.finishedAt !== null;
    host.querySelector('#gym-time').textContent = gym ? `${gym.finishedAt === null ? 'Gym' : 'Finished'} ${Math.floor(Math.max(0, (gym.finishedAt ?? Date.now()) - gym.startedAt) / 60000)} min` : '';
    host.querySelector('#glass-status').textContent = publisher.status;
  };
  publisher.changed = paint;
  host.querySelector('#gym-start').onclick = () => { stopAll(); publisher.start(); afterStart(); };
  host.querySelector('#gym-finish').onclick = () => { stopAll(); publisher.finish(); };
  setInterval(paint, 1000);
  return target => {
    if (target?.dataset.workoutDate === todayISO()) { target.append(host); paint(); }
    else host.remove();
  };
}

export function glassSettings(host) {
  const section = document.createElement('section');
  section.className = 'settings'; section.id = 'glass-settings';
  section.innerHTML = `<h2>Glasses</h2>
    <p class="small">Workout Glass shows the set you are on, your rest timers and the gym clock on your G2 glasses. It follows the exercise you open here, and the phone can stay locked in your pocket.</p>
    <ul class="small glass-help">
      <li><strong>Hold</strong> (long press) does what the bottom line of the glasses shows: "[hold] done" ticks the set and starts the rest timer, "[hold] skip rest" ends a rest early, "[hold] start" starts a timed hold (the set is ticked when it ends), "[hold] use workout" uses the shown workout today. When an exercise is done, a hold goes to the next one; after the last set, it finishes the gym.</li>
      <li><strong>Press</strong>: logs nothing, so a bump cannot tick a set. It makes that bottom line light up for a moment.</li>
      <li><strong>Swipe</strong>: previous or next exercise. On a rest day, swipe to pick a saved workout.</li>
      <li><strong>Double press</strong>: close Workout Glass. Everything is already saved.</li>
    </ul>
    <p class="small muted">These work on the glasses' touchpads and on the R1 ring.</p>`;
  host.append(section);
}
