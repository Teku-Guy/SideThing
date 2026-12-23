import type { PageEvent, PageState, Row } from "./model";

/**
 * The Settings page, drawn over whatever screen is showing. It only draws the state it is
 * given and reports touches; `model.ts` decides what they mean.
 *
 * This is the plain first version. Ticket 016 gives it the prototype's layout.
 */
export function SettingsPage({
  rows,
  state,
  onEvent,
}: {
  rows: readonly Row[];
  state: PageState;
  onEvent: (event: PageEvent) => void;
}) {
  const row = rows[state.row];
  const onOwnPage = state.mode === "editing" && row?.opens === "page";

  return (
    <div role="dialog" aria-label="Settings" className="absolute inset-0 z-10 bg-bk px-6 pt-4">
      <h1 className="text-[26px] font-extrabold tracking-[-0.4px]">
        {onOwnPage && row ? `Settings › ${row.label}` : "Settings"}
      </h1>
      {onOwnPage && row ? (
        <div className="mt-4 grid grid-cols-4 gap-2.5">
          {row.options.map((option, index) => (
            <button
              key={option}
              type="button"
              aria-pressed={index === state.pointer}
              onClick={() => onEvent({ type: "tapOption", option: index })}
              className={`h-24 rounded-look border border-line bg-surface text-[16px] font-bold ${
                index === state.pointer ? "ring-[3px] ring-acc" : ""
              }`}
            >
              {option}
            </button>
          ))}
        </div>
      ) : (
        <ul className="mt-3 flex w-[420px] flex-col gap-1">
          {rows.map((item, index) => {
            const current = index === state.row;
            const editing = current && state.mode === "editing";
            return (
              <li key={item.id}>
                <button
                  type="button"
                  aria-current={current ? "true" : undefined}
                  onClick={() => onEvent({ type: "tapRow", row: index })}
                  className={`flex h-[52px] w-full items-center justify-between rounded-[10px] px-4 text-left ${
                    editing ? "ring-[3px] ring-acc ring-inset" : current ? "bg-acc text-ink" : ""
                  }`}
                >
                  <span className="text-[17px] font-bold">{item.label}</span>
                  <span className="text-[16px] font-semibold whitespace-nowrap">
                    {editing ? `‹ ${item.options[state.values[item.id] ?? 0]} ›` : item.options[state.values[item.id] ?? 0]}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
