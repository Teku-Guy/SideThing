# Tickets

One file per piece of work, small enough for a local model to finish in one sitting.

## Rules for whoever takes a ticket

1. Read `ui/SPEC.md` and the ticket. Read only the files the ticket lists. Never open `reference/prototype.html`: it is too large, and the ticket's slice has what you need.
2. Change only the files the ticket names.
3. Work in a loop, at most five rounds:
   1. Write or change the component.
   2. Run `npm run typecheck` and `npm test`. Fix what they report.
   3. Run the ticket's compare command. Read the report: the pixel share, the area grid and the text list.
   4. Compare the text list with the slice's markup and CSS: same words, same sizes, same weights, same places within a few pixels.
4. Stop when the ticket's "Done when" is met, or after five rounds. Either way, end with the last compare report and a list of what still differs.
5. Do not add a dependency. Do not copy code from any other project.

## Sizes

A ticket's reading list stays under about 40,000 tokens, so it fits a 128K context window with room to work.
