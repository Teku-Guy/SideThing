# Tickets

One file per piece of work, small enough for a local model to finish in one sitting.

## Rules for whoever takes a ticket

1. Read `ui/SPEC.md` and the ticket. Read only the files the ticket lists. Never open `reference/prototype.html`: it is too large, and the ticket's slice has what you need.
2. Change only the files the ticket names.
3. Work in a loop, at most five rounds:
   1. Write or change the component.
   2. Run `npm run typecheck` and `npm test`. Fix what they report.
   3. Run the ticket's compare commands. Read the report: the pixel share, the area grid, and the text list. Each text line says `OK`, or `FIX` with what is wrong and by how many pixels, or `MISSING`, or `EXTRA`.
   4. Fix the `FIX`, `MISSING` and `EXTRA` lines first, then the areas of the grid with the highest share.
4. Stop when the ticket's "Done when" is met, or after five rounds. Either way, end with the last compare report and a list of what still differs.
5. Do not add a dependency. Do not copy code from any other project.

## Where things go

- A look's own screens and tab bar: `src/looks/<look>/`. Its colours: `src/looks/<look>/tokens.css`.
- Before writing a piece, look in `src/components/` and `src/data/` for one that already does it, and reuse it. Tickets for the second look onward list the first look's version of the same screen as an example to read.
- A shared component that needs one more option gets a new prop with a default that keeps today's behaviour. Run the compare for every look that uses it afterwards.

## Order

Tickets run one at a time, in number order. Each starts from the branch with the one before it merged, because several of them add tokens to the same three files.

## Sizes

A ticket's reading list stays under about 40,000 tokens, so it fits a 128K context window with room to work.

## Done

Finished tickets move to `done/`. They are kept as a record: their file paths are the ones in use when they were written.
