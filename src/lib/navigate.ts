/** Goes to an in-app route ("#/expenses/cards"); the hash router picks it up and the back button returns. */
export function navigate(href: string): void {
  window.location.assign(href)
}
