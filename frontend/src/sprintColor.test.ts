import { describe, expect, it } from "vitest";
import { sprintColorStyle } from "./sprintColor";

describe("cores das sprints", () => {
  it("mantém a cor escolhida e escolhe texto legível", () => {
    expect(sprintColorStyle("#000000")).toMatchObject({ backgroundColor: "#000000", color: "#FFFFFF" });
    expect(sprintColorStyle("#FFFFFF")).toMatchObject({ backgroundColor: "#FFFFFF", color: "#000000" });
    expect(sprintColorStyle("#ff4400").backgroundColor).toBe("#ff4400");
  });
  it("usa o azul padrão para sprints antigas ou valores inválidos", () => {
    expect(sprintColorStyle().backgroundColor).toBe("#005EB8");
    expect(sprintColorStyle("url(test)").backgroundColor).toBe("#005EB8");
  });
});
