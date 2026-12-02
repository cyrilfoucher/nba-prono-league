const signUpDateFormat = new Intl.DateTimeFormat("fr-FR", {
  timeZone: "Europe/Paris",
  day: "numeric",
  month: "long",
  year: "numeric",
});

// « Inscription le 2 décembre 2026 »
export function formatSignUpDate(date: Date): string {
  return `Inscription le ${signUpDateFormat.format(date)}`;
}
