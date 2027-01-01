/** Życzenia noworoczne dla ekipy: od północy 1 stycznia do końca 6 stycznia, czasu telefonu. Poza tymi dniami nic. */
export function newYear(now: number): number | null {
  const d = new Date(now); return d.getMonth() === 0 && d.getDate() <= 6 ? d.getFullYear() : null;
}
