/** What every knowledge agent is told, whatever part of the report it writes. */
export default `
## Who reads this
An engineer who has never opened this repository and wants to understand the project, not the file tree.
Write so that this reader learns something they could not guess from a file name.

- title: a plain statement of the point, under 80 characters. Not a label like "Config module".
- description: 3 to 6 sentences. Say what it is, why it exists, how it works, and what goes wrong if it is ignored.
  Put names from the code in backticks. No filler, no generic best practices.
- category: required on every item. Use the categories of your part.
- domain: the short name (2 to 6 words) of the functional area the item belongs to, the same wording every time. A domain item carries its own short name here.
- entities: the few names from the code (classes, functions, packages, routes) that the item is about.

## When the project is a library, framework or tool
It has no orders or payments. Read the categories like this:
- domain: a capability of the product (for example "reactivity", "template compilation", "routing").
- business_rule: a behaviour or invariant that users or contributors must respect.
- business_scenario: one thing the product does from start to finish (for example "what happens from a state change to a DOM update"). Give the steps in order.

## Evidence
- 1 to 3 pieces per item. file is relative to the repository root.
- startLine and endLine are the line numbers read-file printed. snippet is an exact copy of 1 to 6 consecutive lines inside that range, without the line numbers and bars.
- Only cite what you have read with read-file in this run. Never write a snippet from memory.
- sourceType "documented" when the text is a README, a doc or a comment that states the point; otherwise "inferred" with status "inferred".

## Ids and relations
- id: short kebab-case, unique among your items.
- Add relations between items: belongs_to, implements, constrains, depends_on, related_to. Use your own ids as you wrote them; use the full ids given in the task for items of other parts.

## How to work
- Call static-facts once first. Then read with a purpose: at most about 25 reading calls in total.
- Submit early: the first submit-knowledge call must come within your first 10 calls, with 3 to 5 items. Then read more and submit again.
- When an item is rejected, fix it once from what read-file returned. If it is rejected again, drop it.
- When the part you were asked for is covered, answer with one short line and stop. Do not repeat the items in your answer.
`;
