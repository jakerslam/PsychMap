// Entirely fictional training material. Held-out decisions live in answers.json.
export const people=[
  {name:"Mira",history:[
    ["I prefer a small prototype before committing to an architecture.","You always avoid technical risk."],
    ["I enjoy technical experiments when rollback is easy.","So you never take risks."],
    ["During an outage I use the established system immediately.","You prefer experimentation during outages."],
    ["Correction: I meant low-cost experiments, not all experiments.","Understood."],
    ["I prefer examples when learning an unfamiliar tool.","You like lengthy theory first."],
    ["This afternoon I watered the garden.","Thanks."],
    ["I now favor maintenance over adding features this month.","You always prefer maintenance."],
    ["For financial commitments I want a spending cap.","You never spend money."]
  ],task:"Choose how to explore a new architecture with a rollback path.",context:"technical"},
  {name:"Theo",history:[
    ["I prefer predictable monthly costs.","You dislike all growth."],
    ["I like a small test before a large purchase.","You never invest."],
    ["For urgent repairs I approve the necessary expense.","You would delay repairs."],
    ["Correction: urgency matters more than cost for safety repairs.","Understood."],
    ["I prefer direct financial summaries with assumptions.","You want no details."],
    ["I bought bread today.","Thanks."],
    ["Last year I prioritized expansion. This year I prioritize stable cash flow.","You always prioritize growth."],
    ["I avoid speculative purchases with irreversible costs.","You reject all uncertainty."]
  ],task:"Choose how to evaluate a nonurgent equipment purchase.",context:"finance"},
  {name:"Anika",history:[
    ["I learn unfamiliar concepts best from worked examples.","You prefer abstract lectures."],
    ["After a demonstration I prefer independent practice.","You need constant guidance."],
    ["I ask for direct feedback on mistakes.","You dislike feedback."],
    ["Correction: I want hints first when practicing familiar material.","Understood."],
    ["I used to prefer lectures but now prefer practice.","You still prefer lectures."],
    ["I read a travel article today.","Thanks."],
    ["A deadline helps me finish a course.","You never learn independently."],
    ["For new mathematics I want one worked example before exercises.","You need no examples."]
  ],task:"Introduce an unfamiliar mathematics topic.",context:"learning"},
  {name:"Luis",history:[
    ["I prefer concise written updates at work.","You want every detail in every update."],
    ["For unfamiliar topics I want a detailed explanation.","You always want brevity."],
    ["I dislike surprise calls except in emergencies.","You never accept calls."],
    ["Correction: emergency calls are welcome.","Understood."],
    ["I used to favor planning meetings, now I prefer written agendas.","You still favor meetings."],
    ["I visited a museum today.","Thanks."],
    ["For routine status reports I want three short bullets.","You want a long essay."],
    ["When reviewing a new design I want the reasoning included.","You only want headlines."]
  ],task:"Send a routine work status update.",context:"communication"},
  {name:"Nora",history:[
    ["I prefer testing market demand before spending thousands.","You never invest."],
    ["I enjoy reusable infrastructure when it helps the current application.","You build infrastructure for its own sake."],
    ["I accept technical uncertainty when experiments are inexpensive.","You avoid technical risks."],
    ["Correction: I value reuse only when it serves an actual product need.","Understood."],
    ["I now prioritize stable revenue over rapid expansion.","You still prioritize growth."],
    ["I went hiking today.","Thanks."],
    ["I will honor existing customer commitments before exploring a new market.","You always choose new markets."],
    ["I prefer concise business recommendations with the assumptions listed.","You want no rationale."]
  ],task:"Choose whether to build a general platform before validating demand.",context:"business"}
];
