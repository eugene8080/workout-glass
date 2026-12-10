// Keep each side separate; unlabelled historical sets must never become left/right data.
export function liftSeries(lift, { side = "all", metric = "top", cutoff = "", color } = {}) {
  const groups = lift.sided ? (side === "all" ? ["L", "R", null] : [side, null]) : [null];
  return groups.map(group => ({
    id: `${lift.id}:${group || "unsided"}`,
    name: `${lift.name}${group ? ` · ${group === "L" ? "Left" : "Right"}` : lift.sided ? " · Side not recorded" : ""}`,
    color,
    dotted: group === "R",
    points: Object.keys(lift.byDate).sort().filter(date => date >= cutoff).map(date => {
      const sets = lift.byDate[date].filter(s => s.weight > 0 && (group ? s.side === group : !s.side));
      if (!sets.length) return null;
      const value = Math.max(...sets.map(s => metric === "e1rm" && s.reps > 1 ? s.weight * (1 + s.reps / 30) : s.weight));
      return { date, value: Math.round(value * 10) / 10 };
    }).filter(Boolean),
  })).filter(series => series.points.length);
}
