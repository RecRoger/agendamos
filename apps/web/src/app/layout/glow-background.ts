import { Component } from '@angular/core';

/**
 * Fondo "glow": manchas de color desenfocadas (menta, lila, celeste,
 * durazno) detrás del contenido. Fijo a la ventana, no recibe clics.
 */
@Component({
  selector: 'app-glow-background',
  template: `
    <span class="blob mint"></span>
    <span class="blob lilac"></span>
    <span class="blob sky"></span>
    <span class="blob peach"></span>
  `,
  host: { 'aria-hidden': 'true' },
  styles: `
    :host {
      position: fixed;
      inset: 0;
      z-index: 0;
      overflow: hidden;
      pointer-events: none;
    }
    .blob {
      position: absolute;
      border-radius: 50%;
      opacity: 0.6;
      filter: blur(80px);
    }
    .mint {
      background: #8fe3cf;
      width: 420px;
      height: 420px;
      left: -8%;
      top: -60px;
    }
    .lilac {
      background: #c3b5ff;
      width: 460px;
      height: 460px;
      left: 62%;
      top: 40px;
    }
    .sky {
      background: #a9d4ff;
      width: 360px;
      height: 360px;
      left: 30%;
      top: 55%;
    }
    .peach {
      background: #ffc8b0;
      width: 380px;
      height: 380px;
      left: -10%;
      top: 70%;
    }
    @media (max-width: 600px) {
      .blob {
        width: 300px;
        height: 300px;
      }
      .mint {
        left: -30%;
      }
      .lilac {
        left: 50%;
        top: 35%;
      }
      .sky {
        display: none;
      }
      .peach {
        left: -20%;
      }
    }
  `,
})
export class GlowBackground {}
