// Gym controls on each workout page (Start gym / Finish gym and the gym clock), and the Glasses section in
// Settings.
//
// Port note: the original's Settings section created read-only tokens for the separate glasses app.
// Workout Glass draws on the glasses itself, so that section now explains the glasses controls instead.

export function glassControls(publisher, stopAll, afterStart = () => {}) {
  // Own one node, callback and clock for this app runtime; routes only move the node.
  const host = document.createElement('section');
  host.id = 'glass-session'; host.className = 'glass-session'; host.setAttribute('aria-label', 'Gym session');
  host.innerHTML = `<div class="gym-actions"><button class="btn btn-small" id="gym-start">Start gym</button><button class="btn btn-small btn-ghost" id="gym-finish">Finish gym</button>
    <span class="small" id="gym-time"></span></div><p class="small muted" id="glass-status" role="status"></p>`;
  const paint = () => {
    if (!host.isConnected) return;
    const gym = publisher.snapshot.gym;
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
    if (target) { target.append(host); paint(); }
    else host.remove();
  };
}

export function glassSettings(host) {
  const section = document.createElement('section');
  section.className = 'settings'; section.id = 'glass-settings';
  section.innerHTML = `<h2>Glasses</h2>
    <p class="small">Workout Glass shows the set you are on, your rest timers and the gym clock on your G2 glasses. It follows the exercise you open here, and the phone can stay locked in your pocket.</p>
    <ul class="small glass-help">
      <li><strong>Press</strong>: set done; this starts the rest timer. While a rest runs, press to skip it. On a timed hold, press starts the countdown, and the set is ticked when it ends.</li>
      <li><strong>Swipe</strong>: previous or next exercise. On a rest day, swipe to pick a saved workout and press to use it today.</li>
      <li><strong>Double press</strong>: close Workout Glass. Everything is already saved.</li>
    </ul>`;
  host.append(section);
}
