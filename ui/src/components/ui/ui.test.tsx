import { afterEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Button } from "./Button";
import { CreatableCombobox } from "./Combobox";
import { Field, Input } from "./Field";
import { cn } from "@/lib/utils";

afterEach(cleanup);

describe("Field", () => {
  it("shows helper text, and the error replaces it in the same slot", () => {
    const { rerender } = render(
      <Field label="Phone" helper="10 digits">
        {(p) => <Input {...p} />}
      </Field>,
    );
    expect(screen.getByText("10 digits")).toBeTruthy();
    expect(screen.getByLabelText("Phone").getAttribute("aria-invalid")).toBeNull();

    rerender(
      <Field label="Phone" helper="10 digits" error="Enter a 10-digit mobile number">
        {(p) => <Input {...p} />}
      </Field>,
    );
    expect(screen.queryByText("10 digits")).toBeNull();
    const input = screen.getByLabelText("Phone");
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(document.getElementById(input.getAttribute("aria-describedby")!)?.textContent).toBe(
      "Enter a 10-digit mobile number",
    );
  });
});

describe("Button", () => {
  it("is disabled and busy while loading, showing the loading text", () => {
    render(
      <Button loading loadingText="Saving…">
        Save
      </Button>,
    );
    const button = screen.getByRole("button");
    expect(button.hasAttribute("disabled")).toBe(true);
    expect(button.getAttribute("aria-busy")).toBe("true");
    expect(button.textContent).toBe("Saving…");
  });
});

describe("cn", () => {
  it("lets overrides win over base classes, and keeps size and colour separate", () => {
    expect(cn("w-full text-body text-ink", "w-52")).toBe("text-body text-ink w-52");
    expect(cn("text-body", "text-helper")).toBe("text-helper");
  });
});

describe("CreatableCombobox", () => {
  const brands = [
    { id: "b1", name: "Bosch" },
    { id: "b2", name: "Lucas TVS" },
  ];

  function Harness({ onCreate }: { onCreate?: (name: string) => Promise<string | null> }) {
    const [value, setValue] = useState("");
    return (
      <>
        <CreatableCombobox
          options={brands}
          value={value}
          onChange={setValue}
          noneLabel="No brand"
          createLabel="Create brand"
          onCreate={onCreate}
        />
        <output>{value}</output>
      </>
    );
  }

  const options = () => screen.queryAllByRole("option").map((o) => o.textContent);

  it("filters as you type, and offers Create only when no name matches exactly", () => {
    render(<Harness onCreate={async () => "new"} />);
    const input = screen.getByRole("combobox");
    fireEvent.focus(input);
    expect(options()).toEqual(["No brand", "Bosch", "Lucas TVS"]);

    fireEvent.change(input, { target: { value: "bo" } });
    expect(options()).toEqual(["Bosch", "Create brand “bo”"]);

    fireEvent.change(input, { target: { value: "  BOSCH " } });
    expect(options()).toEqual(["Bosch"]);
  });

  it("creates the typed name and selects it", async () => {
    const onCreate = vi.fn(async () => "b3");
    render(<Harness onCreate={onCreate} />);
    const input = screen.getByRole("combobox");
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "  Valeo  " } });
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => expect(screen.getByRole("status", { hidden: true }).textContent).toBe("b3"));
    expect(onCreate).toHaveBeenCalledWith("Valeo");
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("picks with the keyboard and closes on Escape", () => {
    render(<Harness />);
    const input = screen.getByRole("combobox");
    fireEvent.focus(input);
    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "Enter" });
    expect((input as HTMLInputElement).value).toBe("Bosch");

    fireEvent.click(input);
    expect(screen.getByRole("listbox")).toBeTruthy();
    fireEvent.keyDown(input, { key: "Escape" });
    expect(screen.queryByRole("listbox")).toBeNull();
  });
});
