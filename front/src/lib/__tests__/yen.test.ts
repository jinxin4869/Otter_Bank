import { formatYen, parseYen } from "@/lib/yen"

describe("parseYen", () => {
  it.each([
    ["150000", 150000],
    ["150,000", 150000],
    ["１５００００", 150000],
    [" 1000 ", 1000],
  ])("%s を読み取る", (input, expected) => expect(parseYen(input)).toBe(expected))

  it.each(["", "0", "-100", "12.5", "abc", "1000円", "9999999999999"])("%s は null", (input) =>
    expect(parseYen(input)).toBeNull()
  )
})

it("formatYen は桁区切りと円を付ける", () => expect(formatYen(47170)).toBe("47,170円"))
