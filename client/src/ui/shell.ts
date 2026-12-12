/**
 * Fundação do HUD incremental (Fase G do PLANO-HUD, §7.2.1, v1.5.0).
 *
 * Regra da fase: nada de reescrever `innerHTML` inteiro a cada
 * sincronização (250 ms). Texto só muda quando o valor muda; listas
 * reusam os nós existentes. Rolagem, foco e seleção de texto sobrevivem.
 */

/** Atualiza o texto só se mudou. Devolve true se mexeu no DOM. */
export function setTextIfChanged(element: HTMLElement, text: string): boolean {
  if (element.textContent === text) return false;
  element.textContent = text;
  return true;
}

/**
 * Lista incremental de linhas de texto (eventos): um pool de `<div>`
 * reusado entre sincronizações. Linha que não mudou não é tocada;
 * linhas excedentes são escondidas, nunca destruídas/recriadas.
 */
export class IncrementalLines {
  private readonly pool: HTMLDivElement[] = [];

  constructor(private readonly container: HTMLElement) {}

  render(lines: readonly string[]): void {
    for (let index = 0; index < lines.length; index += 1) {
      let node = this.pool[index];
      if (!node) {
        node = document.createElement("div");
        this.pool[index] = node;
        this.container.appendChild(node);
      }
      node.hidden = false;
      setTextIfChanged(node, lines[index]);
    }
    for (let index = lines.length; index < this.pool.length; index += 1) {
      this.pool[index].hidden = true;
    }
  }
}
