/**
 * One Euro filter: smooths strongly when a value is still, and little when it
 * moves fast. Lower `minCutoff` is steadier; higher `beta` follows faster.
 */
export class OneEuro {
  private value: number | undefined;
  private rate = 0;

  constructor(
    private readonly minCutoff: number,
    private readonly beta: number,
  ) {}

  next(input: number, dtSeconds: number): number {
    if (this.value === undefined || dtSeconds <= 0) {
      this.value ??= input;
      return this.value;
    }
    const rate = (input - this.value) / dtSeconds;
    this.rate += (rate - this.rate) * smoothing(1, dtSeconds);
    const cutoff = this.minCutoff + this.beta * Math.abs(this.rate);
    this.value += (input - this.value) * smoothing(cutoff, dtSeconds);
    return this.value;
  }
}

function smoothing(cutoffHz: number, dtSeconds: number): number {
  const r = 2 * Math.PI * cutoffHz * dtSeconds;
  return r / (r + 1);
}
