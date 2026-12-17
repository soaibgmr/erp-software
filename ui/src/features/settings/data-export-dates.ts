export const todayInIndia = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

// 1 April of the financial year that contains `day` (YYYY-MM-DD).
export const financialYearStartOf = (day: string) => {
  const [y, m] = day.split("-").map(Number) as [number, number];
  return `${m >= 4 ? y : y - 1}-04-01`;
};
