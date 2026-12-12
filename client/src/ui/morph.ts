/**
 * Atualização incremental de DOM (PLANO-HUD §7.2.1, revisão pós-Fase L).
 *
 * Dashboard/camadas/opções/eventos geram HTML a cada sincronização, mas
 * reescrever `innerHTML` inteiro destruía os nós: foco de teclado se
 * perdia e um clique em andamento (mousedown num nó, sync no meio,
 * mouseup em outro) sumia. Aqui o HTML novo é reconciliado com o DOM
 * vivo: nó com mesma identidade (tag + id/data-*) é REUSADO — só
 * atributos e texto que mudaram são tocados, como o inspetor da Fase J
 * já fazia à mão. Rolagem, foco e clique sobrevivem porque o nó sob o
 * dedo/cursor continua sendo o mesmo objeto.
 *
 * Se a estrutura muda de verdade (nó some/aparece), só esse trecho é
 * inserido/removido; se o elemento focado sumir na troca, o foco volta
 * para o nó de mesma identidade, quando existir.
 */

/** Identidade estável de um nó para reconciliação. */
function keyOf(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return "#text";
  if (node.nodeType !== Node.ELEMENT_NODE) return `#node${node.nodeType}`;
  const element = node as Element;
  const parts = [element.tagName];
  if (element.id) parts.push(`#${element.id}`);
  for (const attr of element.attributes) {
    if (attr.name.startsWith("data-")) parts.push(`${attr.name}=${attr.value}`);
  }
  return parts.join("|");
}

function syncAttributes(from: Element, to: Element) {
  for (const attr of [...to.attributes]) {
    if (!from.hasAttribute(attr.name)) to.removeAttribute(attr.name);
  }
  for (const attr of from.attributes) {
    if (to.getAttribute(attr.name) !== attr.value) {
      to.setAttribute(attr.name, attr.value);
    }
  }
  // Estado vivo de formulário: atributo `checked` não move a propriedade
  // depois que o usuário mexeu; sincroniza a propriedade sem roubar foco.
  if (to instanceof HTMLInputElement && from instanceof HTMLInputElement) {
    if (to.type === "checkbox" || to.type === "radio") {
      if (to.checked !== from.checked) to.checked = from.checked;
    } else if (document.activeElement !== to && to.value !== from.value) {
      to.value = from.value;
    }
  }
}

function morphNode(from: Node, to: Node) {
  if (from.nodeType === Node.TEXT_NODE && to.nodeType === Node.TEXT_NODE) {
    if (to.textContent !== from.textContent) to.textContent = from.textContent;
    return;
  }
  if (from.nodeType !== Node.ELEMENT_NODE || to.nodeType !== Node.ELEMENT_NODE) return;
  syncAttributes(from as Element, to as Element);
  morphChildren(from, to);
}

function morphChildren(from: Node, to: Node) {
  const fromChildren = [...from.childNodes];
  const toChildren = [...to.childNodes] as ChildNode[];
  let cursor = 0;
  for (const fromChild of fromChildren) {
    const key = keyOf(fromChild);
    // Procura o nó vivo de mesma identidade a partir do cursor; se ele
    // está mais adiante, os do meio sumiram da estrutura nova.
    let matchIndex = -1;
    for (let index = cursor; index < toChildren.length; index += 1) {
      if (keyOf(toChildren[index]) === key) { matchIndex = index; break; }
    }
    if (matchIndex === -1) {
      const inserted = fromChild.cloneNode(true) as ChildNode;
      const reference = toChildren[cursor] ?? null;
      to.insertBefore(inserted, reference);
      toChildren.splice(cursor, 0, inserted);
      cursor += 1;
      continue;
    }
    for (let index = cursor; index < matchIndex; index += 1) {
      toChildren[index].remove();
    }
    toChildren.splice(cursor, matchIndex - cursor);
    const target = toChildren[cursor];
    morphNode(fromChild, target);
    cursor += 1;
  }
  for (let index = cursor; index < toChildren.length; index += 1) {
    toChildren[index].remove();
  }
}

/**
 * Reconcilia `container` com o HTML novo reusando nós vivos.
 * Devolve true se algo mudou no DOM.
 */
export function morphHtml(container: HTMLElement, html: string): boolean {
  const template = document.createElement("template");
  template.innerHTML = html;
  const active = document.activeElement;
  const activeInside = active instanceof HTMLElement && container.contains(active)
    ? active : undefined;
  const activeKey = activeInside ? keyOf(activeInside) : undefined;
  const before = container.innerHTML;
  morphChildren(template.content, container);
  if (activeInside && !activeInside.isConnected && activeKey) {
    const replacement = [...container.querySelectorAll("*")]
      .find((element) => keyOf(element) === activeKey);
    if (replacement instanceof HTMLElement) replacement.focus();
  }
  return container.innerHTML !== before;
}
