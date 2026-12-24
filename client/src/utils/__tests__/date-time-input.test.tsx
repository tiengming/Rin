import "../../test/setup";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, mock } from "bun:test";
import { DateTimeInput, parseDateTimeInput } from "@rin/ui";

afterEach(() => {
  cleanup();
});

describe("parseDateTimeInput", () => {
  it("parses date and time as local wall-clock components", () => {
    const parsed = parseDateTimeInput("2026-12-24 09:30");
    expect(parsed).not.toBeNull();
    expect(parsed!.getFullYear()).toBe(2026);
    expect(parsed!.getMonth()).toBe(11);
    expect(parsed!.getDate()).toBe(24);
    expect(parsed!.getHours()).toBe(9);
    expect(parsed!.getMinutes()).toBe(30);
  });

  it("supports date-only and T-separated values without timezone shifts", () => {
    const dateOnly = parseDateTimeInput("2026-12-24");
    expect(dateOnly).not.toBeNull();
    expect(dateOnly!.getFullYear()).toBe(2026);
    expect(dateOnly!.getMonth()).toBe(11);
    expect(dateOnly!.getDate()).toBe(24);
    expect(dateOnly!.getHours()).toBe(0);
    expect(dateOnly!.getMinutes()).toBe(0);

    const iso = parseDateTimeInput("2026-12-24T18:05");
    expect(iso!.getFullYear()).toBe(2026);
    expect(iso!.getMonth()).toBe(11);
    expect(iso!.getDate()).toBe(24);
    expect(iso!.getHours()).toBe(18);
    expect(iso!.getMinutes()).toBe(5);
  });

  it("rejects invalid dates and times", () => {
    expect(parseDateTimeInput("2026-02-31 10:00")).toBeNull();
    expect(parseDateTimeInput("2026-13-01 10:00")).toBeNull();
    expect(parseDateTimeInput("2026-12-24 24:00")).toBeNull();
    expect(parseDateTimeInput("not a date")).toBeNull();
  });
});

describe("DateTimeInput", () => {
  it("commits typed values on blur instead of on every keystroke", () => {
    const onChange = mock((_value?: Date) => {});
    const initial = new Date(2026, 11, 24, 9, 30);
    const { getByPlaceholderText } = render(<DateTimeInput value={initial} onChange={onChange} />);
    const input = getByPlaceholderText("YYYY-MM-DD HH:mm") as HTMLInputElement;

    expect(input.value).toBe("2026-12-24 09:30");

    fireEvent.focus(input);
    fireEvent.input(input, { target: { value: "2026-12-25 14:45" } });

    expect(onChange).not.toHaveBeenCalled();

    fireEvent.blur(input);

    expect(onChange).toHaveBeenCalledTimes(1);
    const committed = onChange.mock.calls[0]?.[0] as Date;
    expect(committed.getFullYear()).toBe(2026);
    expect(committed.getMonth()).toBe(11);
    expect(committed.getDate()).toBe(25);
    expect(committed.getHours()).toBe(14);
    expect(committed.getMinutes()).toBe(45);
  });

  it("reverts invalid input on blur", () => {
    const onChange = mock((_value?: Date) => {});
    const initial = new Date(2026, 11, 24, 9, 30);
    const { getByPlaceholderText } = render(<DateTimeInput value={initial} onChange={onChange} />);
    const input = getByPlaceholderText("YYYY-MM-DD HH:mm") as HTMLInputElement;

    fireEvent.focus(input);
    fireEvent.input(input, { target: { value: "2026-02-31 10:00" } });
    fireEvent.blur(input);

    expect(onChange).not.toHaveBeenCalled();
    expect(input.value).toBe("2026-12-24 09:30");
  });
});
