import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-performance-bar',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="perf-bar-container">
      <div class="perf-bar-header" *ngIf="title">
        <span class="perf-bar-title">{{ title }}</span>
        <span class="perf-bar-value" [ngClass]="levelClass">
          {{ clampedValue | number : '1.0-1' }}%
        </span>
      </div>

      <div class="perf-bar-track-wrap">
        <div
          class="perf-bar-track"
          role="progressbar"
          [attr.aria-label]="title || 'Performance'"
          [attr.aria-valuenow]="clampedValue"
          aria-valuemin="0"
          aria-valuemax="100"
        >
          <div
            class="perf-bar-fill"
            [ngClass]="levelClass"
            [style.width.%]="clampedValue"
          ></div>
        </div>

        <div class="perf-bar-ticks">
          <span>0</span>
          <span>25</span>
          <span>50</span>
          <span>75</span>
          <span>100</span>
        </div>
      </div>

      <div class="perf-bar-axis-label">Percentage (%)</div>
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
        width: 100%;
      }

      .perf-bar-container {
        width: 100%;
        padding: 4px 4px 0;
        font-family: 'Plus Jakarta Sans', 'Inter', sans-serif;
        color: #475569;
      }

      .perf-bar-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        margin-bottom: 12px;
      }

      .perf-bar-title {
        font-size: 0.95rem;
        font-weight: 600;
        color: #475569;
      }

      .perf-bar-value {
        font-size: 0.9rem;
        font-weight: 700;
        padding: 2px 10px;
        border-radius: 999px;
      }

      .perf-bar-value.high {
        color: #059669;
        background: rgba(52, 211, 153, 0.16);
      }

      .perf-bar-value.mid {
        color: #b45309;
        background: rgba(251, 191, 36, 0.2);
      }

      .perf-bar-value.low {
        color: #e11d48;
        background: rgba(251, 113, 133, 0.18);
      }

      .perf-bar-track-wrap {
        position: relative;
        width: 100%;
      }

      .perf-bar-track {
        width: 100%;
        height: 36px;
        border-radius: 8px;
        background: linear-gradient(
          to right,
          rgba(0, 0, 0, 0.05) 1px,
          transparent 1px
        )
        0 0 / 25% 100% #f1f5f9;
        overflow: hidden;
        position: relative;
      }

      .perf-bar-fill {
        height: 100%;
        border-radius: 8px;
        transition: width 350ms ease;
        box-sizing: border-box;
      }

      .perf-bar-fill.high {
        background: rgba(52, 211, 153, 0.7);
        border: 2px solid rgba(52, 211, 153, 1);
      }

      .perf-bar-fill.mid {
        background: rgba(251, 191, 36, 0.7);
        border: 2px solid rgba(251, 191, 36, 1);
      }

      .perf-bar-fill.low {
        background: rgba(251, 113, 133, 0.7);
        border: 2px solid rgba(251, 113, 133, 1);
      }

      .perf-bar-ticks {
        display: flex;
        justify-content: space-between;
        margin-top: 6px;
        font-size: 0.75rem;
        color: #64748b;
      }

      .perf-bar-axis-label {
        text-align: center;
        margin-top: 4px;
        font-size: 0.75rem;
        color: #64748b;
      }
    `,
  ],
})
export class PerformanceBarComponent {
  @Input() value: number = 0;
  @Input() title: string = 'Overall Performance';

  get clampedValue(): number {
    const num = Number(this.value) || 0;
    return Math.max(0, Math.min(100, num));
  }

  get levelClass(): 'high' | 'mid' | 'low' {
    if (this.clampedValue >= 75) return 'high';
    if (this.clampedValue >= 50) return 'mid';
    return 'low';
  }
}
