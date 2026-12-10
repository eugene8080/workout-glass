import { aliasesFor } from "./exercise-aliases.js";
// Step-by-step instructions for exercises that need more than a video, matched by name.
// Shown on the exercise page under "How to do it".
//
// Port note: these are the original app's general gym guides. Its other guides are left out, and wording
// tied to one person's training is made general.
// The guides describe form only; they are not medical advice.

const GUIDES = [
  // ----- holds -----
  {
    match: /wall.?sit/i,
    intro: "A hold that works the thighs.",
    steps: [
      "Stand with your back against a wall and feet hip-width apart, about 40–60 cm out from the wall.",
      "Slide down until your knees are bent to 60–90 degrees.",
      "Keep your knees over your ankles, not past your toes, and your weight through your heels.",
      "Hold and breathe normally; don't hold your breath.",
      "Slide back up the wall to finish.",
    ],
  },

  // ----- thighs -----
  {
    match: /single.?leg extension|leg extension/i,
    intro: "Knee extension on the machine, smooth and controlled.",
    steps: [
      "Adjust the seat so your knee lines up with the machine's pivot, and the pad sits on the lower shin just above the ankle. Sit back against the seat and hold the handles.",
      "Lift in 1–2 seconds, pause briefly, and lower in 2–3 seconds. No swinging.",
      "Add weight only when every rep of every set looks the same.",
    ],
  },
  {
    match: /leg press/i,
    intro: "Slow and controlled, the same depth every time.",
    steps: [
      "Sit with your back flat against the pad. Put your feet in the middle of the platform (one foot for single-leg work, the other resting on the frame).",
      "Keep your knees in line with your second toe all the way; don't let them cave inwards.",
      "Lower slowly (about 3 seconds, or as the note says) to a depth you can control.",
      "Press through the whole foot back up, stopping just short of locking the knees hard.",
      "Use the same depth each session so you can compare weights.",
    ],
  },

  // ----- split squats -----
  {
    match: /bulgarian/i,
    intro: "A split squat with the back foot raised on a bench.",
    steps: [
      "Stand in front of a bench and put the top of your back foot on it, laces down.",
      "Place the front foot far enough forward that at the bottom your front knee is roughly over the middle of your foot.",
      "Lower over 2–3 seconds until the back knee is near the floor or the front thigh is about level. A slight forward lean is fine.",
      "Drive up through the front heel. Keep the front knee in line with your second toe.",
      "Hold dumbbells to make it harder once the reps are easy.",
    ],
  },
  {
    match: /split squat|lunge/i,
    intro: "A split-stance squat, lowering slowly.",
    steps: [
      "Take a long stride: front foot flat, back heel up, feet hip-width apart.",
      "Lower over about 3 seconds until the back knee is just off the floor.",
      "Keep the front knee over the middle of the foot, in line with the second toe, and the trunk upright.",
      "Push up through the front heel. Do all the reps on one leg, then switch.",
    ],
  },

  // ----- hamstrings and hips -----
  {
    match: /nordic/i,
    intro: "Lowering strength for the hamstrings.",
    steps: [
      "Kneel on a pad with your ankles anchored under something solid or held by a partner. Keep a straight line from knees to head.",
      "Lower your body forward as slowly as you can, resisting with the hamstrings, without bending at the hips.",
      "When you can't hold it any more, catch yourself with your hands like a push-up, then push back up with your arms.",
    ],
  },
  {
    match: /leg curl|hamstring curl/i,
    intro: "Hamstring curl on the machine.",
    steps: [
      "Line your knee up with the machine's pivot and put the pad just above your heels.",
      "Curl up in 1–2 seconds, squeeze briefly, then lower in about 3 seconds.",
      "Keep your hips down on the pad (lying) or back against the seat (seated). No jerking.",
    ],
  },
  {
    match: /single.?leg rdl|single.?leg romanian/i,
    intro: "A one-leg hip hinge for the hamstrings and balance.",
    steps: [
      "Stand on one leg with a soft knee, holding a dumbbell in the opposite hand or both hands.",
      "Hinge at the hip: push your hips back and let the free leg extend straight behind you in line with your body.",
      "Keep your hips square to the floor (don't let the free hip open up) and your back flat.",
      "Lower until your body is nearly level or you feel a strong hamstring stretch, then drive the hip forward to stand.",
      "Lightly touch a wall for balance if you need to.",
    ],
  },
  {
    match: /\brdl\b|romanian/i,
    intro: "A barbell hip hinge for the hamstrings and glutes.",
    steps: [
      "Stand with feet hip-width apart, holding the bar over the middle of your feet with a shoulder-width grip.",
      "Unlock your knees slightly and keep them at that angle throughout.",
      "Push your hips back and slide the bar down your thighs, close to your legs, with your back flat.",
      "Go down until you feel a strong hamstring stretch, usually just below the knees to mid-shin, without your back rounding.",
      "Drive your hips forward to stand tall and squeeze your glutes.",
    ],
  },
  {
    match: /single.?leg hip thrust/i,
    intro: "A one-leg hip thrust with your upper back on a bench.",
    steps: [
      "Sit on the floor with your upper back against a bench, just below the shoulder blades.",
      "Plant one foot in the middle, knee bent, and lift the other leg with the knee bent.",
      "Tuck your chin and keep your ribs down, then drive through the heel to lift your hips until your body is level.",
      "Keep your hips level, squeeze the glute for 1–2 seconds at the top, and lower under control.",
      "Rest a dumbbell on the working hip to make it harder.",
    ],
  },
  {
    match: /hip thrust/i,
    intro: "A glute exercise with your upper back on a bench.",
    steps: [
      "Sit on the floor with your upper back against a bench, just below the shoulder blades, and a padded bar or dumbbell across your hips.",
      "Feet flat and hip-width apart, positioned so your knees are at about 90 degrees at the top.",
      "Tuck your chin and keep your ribs down, then drive through your heels to lift your hips until your body is level from shoulders to knees.",
      "Squeeze your glutes for 1–2 seconds at the top without arching your lower back, then lower under control.",
    ],
  },
  {
    match: /glute bridge/i,
    intro: "A floor bridge, with a 2-second squeeze at the top.",
    steps: [
      "Lie on your back with knees bent, feet flat and hip-width apart, heels about a hand's length from your bottom.",
      "Brace your stomach lightly, squeeze your buttocks and push through your heels to lift your hips until shoulders, hips and knees are in a line.",
      "Don't arch your lower back to get higher. Hold for 2 seconds at the top.",
      "Lower over 2–3 seconds. To progress, do it on one leg or rest a weight on your hips.",
    ],
  },
  {
    match: /lateral walk|band walk|monster walk/i,
    intro: "Side steps against a band, for the side of the hips.",
    steps: [
      "Put a mini band just above your knees or around your ankles.",
      "Stand with feet hip-width apart, knees slightly bent in a quarter squat, chest up.",
      "Step sideways, leading with the heel, keeping tension on the band the whole time. Don't let your feet come together.",
      "Keep your knees pointing over your toes and your hips level. Take small, controlled steps.",
    ],
  },

  // ----- calves -----
  {
    match: /calf raise/i,
    intro: "Calf strength, standing on a step.",
    steps: [
      "Stand with the balls of your feet (or one foot, for single-leg) on the edge of a step, holding something for balance.",
      "Rise up as high as you can in about a second and pause.",
      "Lower over 2–3 seconds until your heels are below the step.",
      "Keep your knees straight. Hold a dumbbell to make it harder once 15 is easy.",
    ],
  },

  // ----- stretches -----
  {
    match: /hip flexor stretch|half.?kneeling|couch/i,
    intro: "Stretches the front of the hip and thigh. Hold 45 seconds on each side.",
    steps: [
      "Kneel on one knee on a cushion, with the other foot flat in front and that knee at 90 degrees.",
      "Stand tall, tuck your pelvis under and squeeze the glute of the kneeling side.",
      "Shift your weight forward slightly until you feel a stretch at the front of the hip.",
      "Reach the arm on the kneeling side overhead for a stronger stretch.",
    ],
  },

  // ----- cardio -----
  {
    match: /bike|cycl/i,
    intro: "Easy cycling to warm up or cool down.",
    steps: [
      "Set the seat so your knee is slightly bent (about 25–30 degrees) at the bottom of the pedal stroke.",
      "Use light resistance at an easy pace, around 80–90 rpm, where you could hold a conversation.",
    ],
  },

  // ----- jumps and balance -----
  {
    match: /box jump/i,
    intro: "Jumping up onto a low box, then stepping down.",
    steps: [
      "Stand facing a box about 20–30 cm high, feet hip-width apart.",
      "Swing your arms and jump up onto the box.",
      "Land softly on both feet with your hips back and knees over your toes, then stand tall.",
      "Step down, don't jump down. Reset before each rep.",
    ],
  },
  {
    match: /countermovement jump|jump squat|vertical jump/i,
    intro: "A jump straight up with a soft, controlled landing.",
    steps: [
      "Stand with feet hip-width apart.",
      "Dip quickly into a quarter squat while swinging your arms back.",
      "Jump straight up as high as you can, swinging your arms up.",
      "Land softly on both feet and hold for 2 seconds, knees over your toes, hips back.",
    ],
  },
  {
    match: /balance/i,
    intro: "30-second holds on each leg.",
    steps: [
      "Stand on one leg next to a wall or counter, knee slightly bent.",
      "Cross your arms or put your hands on your hips.",
      "Hold for 30 seconds. Touch down or grab the support if you need to, then carry on.",
      "When it's easy, close your eyes or stand on a cushion.",
    ],
  },
];

/** The guide for an exercise name, or null. */
export function howTo(name) {
  const lookup = name || "";
  return GUIDES.find(g => g.match.test(lookup)) || GUIDES.find(g => aliasesFor(lookup).some(alias => g.match.test(alias))) || null;
}
