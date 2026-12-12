/**
 * Inspetores completos (Fase J do PLANO-HUD §3.3, v1.8.0).
 *
 * Um inspetor para cada coisa clicável — pessoa, família/casa,
 * empresa/serviço, obra/lote, rua/praça/lugar — sempre no mesmo lugar
 * (painel à direita; folha inferior no celular) e com a mesma
 * estrutura: nome, estado agora, detalhes, ações.
 *
 * Nada inventado: cada campo vem do estado real da simulação
 * (resident/factory/house/growth/economy/layout) ou é derivado dele
 * com a derivação dita na tela. A "decisão atual explicada" deriva de
 * destino + estado + pensamento registrados e das necessidades/
 * dinheiro que movem a escolha na simulação — a simulação não guarda
 * o motivo sorteado, então a frase é leitura do estado, não citação.
 *
 * Atualização incremental (§7.2.1): o esqueleto DOM nasce uma vez por
 * seleção; cada sincronização só troca texto/largura de barra que
 * mudou e só reconstrói uma lista quando o conteúdo dela muda.
 * Rolagem e foco sobrevivem (foco dentro de lista reconstruída volta
 * para o mesmo botão).
 */
import { itemNames, type ItemId, type Resident, type SkillId, type WorldState } from "../../../shared/types";
import {
  appearanceForId, BUILD_LABELS, canWork, COLLEGE_SUBJECT_LABELS, HAIRCUT_LABELS,
  isEnrolledHigherEd, isHigherEdCompleted, isRetired, isSchoolAge,
  meetsProfessionRequirement, namedProfessionFor, NAMED_PROFESSION_LABELS,
  outfitDurabilityDays, outfitNeedsReplacement, OUTFIT_STYLE_LABELS,
  PROFESSION_LABELS, SHIFT_LABELS, stageForAge,
} from "../../../shared/life";
import { BASE_PRICES, familyMoneyFor, isPublicServiceFactory, priceForItem } from "../../../shared/economy";
import {
  condoFeeFor, houseBandFor, houseCapacityFor, houseValueFor, monthlyRentFor,
  PROJECT_SPECS, PROJECT_STAGE_LABELS, projectDurationFor, projectProgressFor,
  projectStageFor, RENOVATION_THRESHOLD,
} from "../../../shared/housing";
import {
  cityLayout, houseLotById, lotById, lots, streetById, streets,
  STREET_HALF_CORRIDOR_M,
} from "../../../shared/layout";
import { reputationLabelFor } from "../../../shared/reputation";
import { insideDoorFor, type Selection } from "../picking";
import {
  BOTTOM_COLORS, GRAY_HAIR, HAIR_COLORS, SHOE_COLORS, SKIN_TONES, TOP_COLORS,
} from "../workers/createWorker";
import type { WorldIndex } from "./worldIndex";
import { escapeHtml } from "./events";
import { money } from "./dashboard";
import { houseLabel } from "./search";

export type { Selection };

/** Hora decimal da personalidade como "22h35". */
const hourLabel = (hour: number) => {
  const total = Math.round(hour * 60);
  return `${Math.floor(total / 60) % 24}h${String(total % 60).padStart(2, "0")}`;
};

export const SKILL_LABELS: Record<SkillId, string> = {
  "operar-usina": "operar usina",
  panificacao: "panificação",
  atendimento: "atendimento",
  ensino: "ensino",
  saude: "saúde",
  vendas: "vendas",
  estoque: "estoque",
  alvenaria: "alvenaria",
  carpintaria: "carpintaria",
  extracao: "extração",
  agricultura: "agricultura",
  culinaria: "culinária",
  marcenaria: "marcenaria",
  carregar: "carregar peso",
};

const STATE_LABELS: Record<Resident["state"], string> = {
  idle: "parado(a)",
  walking: "andando",
  working: "trabalhando",
  sleeping: "dormindo",
  eating: "comendo",
  leisure: "relaxando",
  socializing: "conversando",
  studying: "estudando",
  building: "na obra",
  waiting: "na fila",
  shopping: "comprando",
};

function addressOf(homeId: string): string {
  const lot = houseLotById(homeId);
  if (!lot) return houseLabel(homeId);
  const street = streetById(lot.street);
  return street ? `${houseLabel(homeId)} · ${street.name}, ${lot.number}` : houseLabel(homeId);
}

function lotAddress(lotId: string): string {
  const lot = lotById(lotId);
  if (!lot) return lotId;
  const street = streetById(lot.street);
  return street ? `${street.name}, ${lot.number}` : lotId;
}

function nearestStreetName(x: number, z: number): string | undefined {
  let best: { name: string; offset: number } | undefined;
  for (const street of streets) {
    const offset = street.axis === "x" ? Math.abs(z - street.at) : Math.abs(x - street.at);
    const along = street.axis === "x" ? x : z;
    if (offset > STREET_HALF_CORRIDOR_M + 6 || along < street.from || along > street.to) continue;
    if (!best || offset < best.offset) best = { name: street.name, offset };
  }
  return best?.name;
}

/** Onde a pessoa está agora, em palavras (estado real, sem chute). */
export function whereLabel(world: WorldState, index: WorldIndex, resident: Resident): string {
  if (!resident.alive) return "morreu";
  if (resident.queueBuildingId) {
    const building = index.factoryById.get(resident.queueBuildingId)?.name
      ?? (resident.queueBuildingId === "escola" ? "Escola" : resident.queueBuildingId);
    return `na fila da ${building} (posição ${(resident.queueSlot ?? 0) + 1})`;
  }
  const inside = insideDoorFor(world, resident);
  if (inside) return inside.label;
  if (resident.location === "plaza") return "na Praça Central";
  const street = nearestStreetName(resident.position.x, resident.position.z);
  return street ? `na ${street}` : "na rua";
}

function pathRemainingM(resident: Resident): number {
  let total = 0;
  let from = resident.position;
  for (const point of resident.path) {
    total += Math.hypot(point.x - from.x, point.z - from.z);
    from = point;
  }
  return Math.round(total);
}

export interface Decision {
  /** Frase curta do balão sobre a pessoa selecionada/seguida. */
  short: string;
  /** Manchete do inspetor: o que ela está fazendo agora. */
  headline: string;
  /** Por quê, derivado de destino/necessidades/dinheiro registrados. */
  explanation: string;
}

/**
 * Decisão atual explicada (§3.3/§6.2): destino, motivo/necessidade e
 * dinheiro derivados do estado real. Exemplo do plano: "indo para a
 * padaria porque está com fome e tem R$ 12".
 */
export function decisionFor(
  world: WorldState,
  index: WorldIndex,
  resident: Resident,
): Decision {
  const needs = resident.needs;
  const hunger = Math.round(100 - needs.hunger); // needs.hunger é saciedade
  const energy = Math.round(needs.energy);
  const thought = resident.thought || STATE_LABELS[resident.state];
  const job = resident.jobFactoryId ? index.factoryById.get(resident.jobFactoryId) : undefined;
  const queueBuilding = resident.queueBuildingId
    ? index.factoryById.get(resident.queueBuildingId)?.name ?? resident.queueBuildingId
    : undefined;
  const remaining = resident.state === "walking" ? pathRemainingM(resident) : 0;
  const walkingClause = remaining > 0 ? ` Faltam ~${remaining} m a pé.` : "";

  const needClause = (): string => {
    switch (resident.destination) {
      case "eat":
      case "shop":
        return `está com fome ${hunger}/100 (saciedade ${Math.round(needs.hunger)})`;
      case "sleep":
        return `a energia está em ${energy}/100`;
      case "leisure":
        return `a diversão está em ${Math.round(needs.fun)}/100`;
      case "social":
        return `o social está em ${Math.round(needs.social)}/100`;
      case "work":
        return job
          ? `é o turno ${SHIFT_LABELS[resident.shift]} na ${job.name} e o salário é ${money(resident.wagePerHour)}/h`
          : "é horário de trabalho";
      case "school":
        return `tem ${resident.ageYears} anos e é horário de aula (8h–12h)`;
      case "college":
        return "é horário de aula da faculdade (13h–17h)";
      case "building":
        return "é o pedreiro da obra em horário de canteiro (8h–17h)";
      case "haul":
        return resident.carrying
          ? `leva ${resident.carrying.amount} ${itemNames[resident.carrying.item]} para quem consome`
          : "transporta material a pé";
      default:
        return `nenhuma necessidade urgente agora (energia ${energy}, saciedade ${Math.round(needs.hunger)})`;
    }
  };

  // Bloqueios registrados no pensamento têm explicação própria, com número.
  if (thought.includes("sem dinheiro para o pão")) {
    const price = world.economy?.prices.pao ?? BASE_PRICES.pao;
    return {
      short: `sem dinheiro para o pão · tem ${money(resident.money)}`,
      headline: "Desistiu da fila: sem dinheiro para o pão",
      explanation: `O pão custa ${money(price)} hoje e ela tem ${money(resident.money)} no bolso (fome ${hunger}/100).`,
    };
  }
  if (thought.includes("prateleira vazia")) {
    // Sem queueBuildingId (limpo ao sair da fila) não se presume a
    // Padaria: frase neutra em vez de afirmar a loja errada.
    const shop = resident.queueBuildingId
      ? index.factoryById.get(resident.queueBuildingId)
      : undefined;
    return {
      short: `prateleira vazia${shop ? ` na ${shop.name}` : ""}`,
      headline: "Desistiu da fila: prateleira vazia",
      explanation: `${shop?.name ?? "A loja"} está sem pão no estoque (fome ${hunger}/100, tem ${money(resident.money)}).`,
    };
  }
  if (thought.includes("turma lotada")) {
    return {
      short: "turma lotada — esperando vaga na escola",
      headline: "Esperando vaga na escola",
      explanation: `A turma está cheia para as salas/professores atuais; ela espera na fila em vez de furar a capacidade.`,
    };
  }
  if (thought.includes("sem qualificação")) {
    return {
      short: "sem qualificação para o posto",
      headline: "Saiu do trabalho: sem qualificação para o posto",
      explanation: job
        ? `O posto na ${job.name} exige ${PROFESSION_LABELS[job.requiredProfession]}+ e a profissão dela é ${PROFESSION_LABELS[resident.profession]}.`
        : "A profissão dela não atende ao posto.",
    };
  }
  if (thought.includes("fim do turno")) {
    return {
      short: `fim do turno${job ? ` na ${job.name}` : ""}`,
      headline: "Fim do turno — saindo do trabalho",
      explanation: `Turno ${SHIFT_LABELS[resident.shift]} encerrado; energia ${energy}/100, fome ${hunger}/100.`,
    };
  }

  const moneyClause = resident.destination === "shop" || resident.destination === "eat"
    ? ` e tem ${money(resident.money)}`
    : "";
  const headline = `${thought.charAt(0).toUpperCase()}${thought.slice(1)}`;
  let explanation = `Porque ${needClause()}${moneyClause}.${walkingClause}`;
  if (resident.state === "waiting" && queueBuilding) {
    explanation = `Esperando a vez na fila da ${queueBuilding} (posição ${(resident.queueSlot ?? 0) + 1}) porque ${needClause()}${moneyClause}.`;
  } else if (resident.state === "working" && job) {
    explanation = `Trabalhando na ${job.name} — ${needClause()}. Desempenho ${resident.performance}/100.`;
  } else if (resident.state === "sleeping") {
    explanation = `Dormindo em casa para recuperar energia (agora ${energy}/100; acorda por volta das ${hourLabel(resident.personality.wakeHour)}).`;
  } else if (resident.state === "eating") {
    explanation = `Comendo em casa (fome ${hunger}/100, saciedade subindo).`;
  } else if (resident.state === "studying") {
    explanation = resident.insideId === "faculdade"
      ? `Na faculdade — ${needClause()}.`
      : `Na escola — ${needClause()}; ${resident.educationDays} dia(s) letivos frequentados.`;
  } else if (resident.state === "shopping") {
    const shop = resident.insideId ? index.factoryById.get(resident.insideId) : undefined;
    explanation = `Comprando pão${shop ? ` na ${shop.name}` : ""} porque ${needClause()}${moneyClause}.`;
  } else if (resident.state === "building") {
    explanation = `No canteiro — ${needClause()}. Energia ${energy}/100, fome ${hunger}/100.`;
  } else if (resident.state === "leisure" || resident.state === "socializing" || resident.state === "idle") {
    const place = resident.location === "plaza" ? "na Praça Central" : "na rua";
    explanation = resident.state === "socializing"
      ? `Conversando ${place} — social em ${Math.round(needs.social)}/100, diversão ${Math.round(needs.fun)}/100.`
      : `Aproveitando ${place} sem necessidade urgente: diversão ${Math.round(needs.fun)}/100, energia ${energy}/100, fome ${hunger}/100.`;
  } else if (resident.carrying) {
    const target = resident.haulTargetId
      ? index.factoryById.get(resident.haulTargetId)?.name ?? resident.haulTargetId
      : undefined;
    explanation = `Carregando ${resident.carrying.amount} ${itemNames[resident.carrying.item]}${target ? ` para a ${target}` : ""} a pé (anda mais devagar com carga).${walkingClause}`;
  }
  const shortText = resident.state === "leisure"
    ? `relaxando · diversão ${Math.round(needs.fun)}`
    : resident.state === "socializing"
      ? `conversando · social ${Math.round(needs.social)}`
      : thought;
  const shortNeed = resident.destination === "eat" || resident.destination === "shop"
    ? ` · fome ${hunger} · ${money(resident.money)}`
    : resident.destination === "sleep" ? ` · energia ${energy}`
    : resident.carrying ? ` · ${resident.carrying.amount} ${itemNames[resident.carrying.item]}`
    : "";
  return { short: `${shortText}${shortNeed}`, headline, explanation };
}

// --- Retrato do kit visual -------------------------------------------------
// Composição fiel das peças/cores reais da pessoa (mesmas paletas do
// boneco 3D em workers/createWorker.ts): pele, cabelo/corte, peça de
// cima/baixo/sapato, casaco, chapéu e estampa do conjunto atual.

const cssColor = (hex: number) => `#${hex.toString(16).padStart(6, "0")}`;

export function portraitSvg(resident: Resident): string {
  const appearance = resident.appearance ?? appearanceForId(resident.id);
  const outfit = resident.outfit;
  const skin = cssColor(SKIN_TONES[appearance.skinTone % SKIN_TONES.length]);
  const hair = cssColor(resident.ageYears >= 60 || appearance.haircut === "grisalho"
    ? GRAY_HAIR
    : HAIR_COLORS[appearance.hairColor % HAIR_COLORS.length]);
  const top = cssColor(TOP_COLORS[outfit.top % TOP_COLORS.length]);
  const bottom = cssColor(BOTTOM_COLORS[outfit.bottom % BOTTOM_COLORS.length]);
  const shoes = cssColor(SHOE_COLORS[outfit.shoes % SHOE_COLORS.length]);
  const child = resident.ageYears < 13;
  const teen = resident.ageYears < 18;
  const buildHalf = appearance.build === "magro" ? 15 : appearance.build === "forte" ? 21 : 18;
  const cx = 60;
  const headR = child ? 17 : teen ? 15 : 14;
  const headCy = child ? 34 : 30;
  const shoulderY = headCy + headR + 4;
  const hipY = shoulderY + (child ? 30 : 38);
  const footY = 142;
  const legTop = outfit.topKind === "vestido" ? hipY + 16 : hipY;
  const pattern = outfit.pattern === "listras"
    ? [0.3, 0.55, 0.8].map((f) => `<rect x="${cx - buildHalf}" y="${shoulderY + (hipY - shoulderY) * f}" width="${buildHalf * 2}" height="3" fill="#ffffff" opacity="0.45"/>`).join("")
    : outfit.pattern === "bolinhas"
      ? [[-9, 10], [7, 18], [-4, 27], [10, 33]].map(([dx, dy]) => `<circle cx="${cx + dx}" cy="${shoulderY + dy}" r="2.6" fill="#ffffff" opacity="0.5"/>`).join("")
      : outfit.pattern === "xadrez"
        ? `<rect x="${cx - 3}" y="${shoulderY}" width="6" height="${hipY - shoulderY}" fill="#ffffff" opacity="0.3"/><rect x="${cx - buildHalf}" y="${shoulderY + 14}" width="${buildHalf * 2}" height="5" fill="#ffffff" opacity="0.3"/>`
        : "";
  const hairShape = appearance.haircut === "careca" ? ""
    : appearance.haircut === "longo"
      ? `<path d="M ${cx - headR - 2} ${headCy + 22} L ${cx - headR - 2} ${headCy - 4} A ${headR + 2} ${headR + 2} 0 0 1 ${cx + headR + 2} ${headCy - 4} L ${cx + headR + 2} ${headCy + 22} L ${cx + headR - 4} ${headCy + 22} L ${cx + headR - 4} ${headCy - 2} A ${headR - 3} ${headR - 3} 0 0 0 ${cx - headR + 4} ${headCy - 2} L ${cx - headR + 4} ${headCy + 22} Z" fill="${hair}"/>`
      : appearance.haircut === "coque"
        ? `<circle cx="${cx}" cy="${headCy - headR - 4}" r="6" fill="${hair}"/><path d="M ${cx - headR} ${headCy + 2} A ${headR} ${headR} 0 0 1 ${cx + headR} ${headCy + 2} L ${cx + headR} ${headCy - 4} A ${headR} ${headR} 0 0 0 ${cx - headR} ${headCy - 4} Z" fill="${hair}"/>`
        : appearance.haircut === "medio" || appearance.haircut === "grisalho"
          ? `<path d="M ${cx - headR - 1} ${headCy + 9} L ${cx - headR - 1} ${headCy - 3} A ${headR + 1} ${headR + 1} 0 0 1 ${cx + headR + 1} ${headCy - 3} L ${cx + headR + 1} ${headCy + 9} L ${cx + headR - 5} ${headCy + 9} L ${cx + headR - 5} ${headCy - 3} A ${headR - 4} ${headR - 4} 0 0 0 ${cx - headR + 5} ${headCy - 3} L ${cx - headR + 5} ${headCy + 9} Z" fill="${hair}"/>`
          : `<path d="M ${cx - headR} ${headCy + 1} A ${headR} ${headR} 0 0 1 ${cx + headR} ${headCy + 1} L ${cx + headR} ${headCy - 5} A ${headR} ${headR} 0 0 0 ${cx - headR} ${headCy - 5} Z" fill="${hair}"/>`;
  const hat = outfit.hat === "bone"
    ? `<path d="M ${cx - headR} ${headCy - 6} A ${headR} ${headR} 0 0 1 ${cx + headR} ${headCy - 6} Z" fill="${top}"/><rect x="${cx + headR - 4}" y="${headCy - 8}" width="14" height="4" rx="2" fill="${top}"/>`
    : outfit.hat === "chapeu"
      ? `<ellipse cx="${cx}" cy="${headCy - headR + 5}" rx="${headR + 9}" ry="4.5" fill="#c9a86a"/><path d="M ${cx - headR + 2} ${headCy - headR + 5} A ${headR - 2} ${headR - 2} 0 0 1 ${cx + headR - 2} ${headCy - headR + 5} Z" fill="#b8934f"/>`
      : outfit.hat === "touca"
        ? `<path d="M ${cx - headR} ${headCy - 3} A ${headR} ${headR} 0 0 1 ${cx + headR} ${headCy - 3} Z" fill="${bottom}"/><rect x="${cx - headR}" y="${headCy - 6}" width="${headR * 2}" height="5" rx="2" fill="${bottom}"/>`
        : "";
  const glasses = appearance.accessory === 3
    ? `<g stroke="#263238" stroke-width="1.8" fill="none"><circle cx="${cx - 6}" cy="${headCy + 2}" r="4.6"/><circle cx="${cx + 6}" cy="${headCy + 2}" r="4.6"/><path d="M ${cx - 1.4} ${headCy + 2} H ${cx + 1.4}"/></g>`
    : "";
  const legs = outfit.bottomKind === "saia" || outfit.topKind === "vestido"
    ? `<path d="M ${cx - buildHalf + 2} ${legTop - 14} L ${cx + buildHalf - 2} ${legTop - 14} L ${cx + buildHalf + 4} ${legTop + 8} L ${cx - buildHalf - 4} ${legTop + 8} Z" fill="${outfit.topKind === "vestido" ? top : bottom}"/>
       <rect x="${cx - 11}" y="${legTop + 8}" width="8" height="${footY - legTop - 14}" fill="${skin}"/>
       <rect x="${cx + 3}" y="${legTop + 8}" width="8" height="${footY - legTop - 14}" fill="${skin}"/>`
    : outfit.bottomKind === "shorts"
      ? `<rect x="${cx - buildHalf + 2}" y="${hipY}" width="${buildHalf - 3}" height="17" fill="${bottom}"/>
         <rect x="${cx + 1}" y="${hipY}" width="${buildHalf - 3}" height="17" fill="${bottom}"/>
         <rect x="${cx - buildHalf + 4}" y="${hipY + 17}" width="9" height="${footY - hipY - 23}" fill="${skin}"/>
         <rect x="${cx + 3}" y="${hipY + 17}" width="9" height="${footY - hipY - 23}" fill="${skin}"/>`
      : `<rect x="${cx - buildHalf + 2}" y="${hipY}" width="${buildHalf - 3}" height="${footY - hipY - 7}" fill="${bottom}"/>
         <rect x="${cx + 1}" y="${hipY}" width="${buildHalf - 3}" height="${footY - hipY - 7}" fill="${bottom}"/>`;
  const coat = outfit.coat !== "nenhum"
    ? `<path d="M ${cx - buildHalf - 5} ${shoulderY - 2} L ${cx - buildHalf + 3} ${shoulderY - 2} L ${cx - buildHalf + 1} ${hipY + 12} L ${cx - buildHalf - 6} ${hipY + 12} Z" fill="#5d4037"/>
       <path d="M ${cx + buildHalf + 5} ${shoulderY - 2} L ${cx + buildHalf - 3} ${shoulderY - 2} L ${cx + buildHalf - 1} ${hipY + 12} L ${cx + buildHalf + 6} ${hipY + 12} Z" fill="#5d4037"/>`
    : "";
  const torso = outfit.topKind === "vestido"
    ? `<path d="M ${cx - buildHalf} ${shoulderY} L ${cx + buildHalf} ${shoulderY} L ${cx + buildHalf - 3} ${legTop - 12} L ${cx - buildHalf + 3} ${legTop - 12} Z" fill="${top}"/>`
    : `<rect x="${cx - buildHalf}" y="${shoulderY}" width="${buildHalf * 2}" height="${hipY - shoulderY + 3}" rx="5" fill="${top}"/>`;
  const uniformStripe = outfit.topKind === "uniforme"
    ? `<rect x="${cx - buildHalf}" y="${shoulderY + 9}" width="${buildHalf * 2}" height="4" fill="#ffffff" opacity="0.55"/>`
    : outfit.topKind === "camisa"
      ? `<rect x="${cx - 1.5}" y="${shoulderY}" width="3" height="${hipY - shoulderY}" fill="#000000" opacity="0.18"/>`
      : outfit.topKind === "moletom"
        ? `<rect x="${cx - 9}" y="${hipY - 13}" width="18" height="10" rx="3" fill="#000000" opacity="0.14"/>`
        : "";
  return `<svg viewBox="0 0 120 150" role="img" aria-label="Retrato de ${escapeHtml(resident.name)} com a roupa e o cabelo reais dela">
    <rect x="2" y="2" width="116" height="146" rx="12" fill="#000000" opacity="0.14"/>
    ${legs}
    <rect x="${cx - buildHalf + 1}" y="${footY - 7}" width="15" height="7" rx="3" fill="${shoes}"/>
    <rect x="${cx + buildHalf - 16}" y="${footY - 7}" width="15" height="7" rx="3" fill="${shoes}"/>
    <rect x="${cx - buildHalf - 9}" y="${shoulderY + 3}" width="9" height="${hipY - shoulderY + 8}" rx="4.5" fill="${top}"/>
    <rect x="${cx + buildHalf}" y="${shoulderY + 3}" width="9" height="${hipY - shoulderY + 8}" rx="4.5" fill="${top}"/>
    <circle cx="${cx - buildHalf - 4.5}" cy="${hipY + 14}" r="4.6" fill="${skin}"/>
    <circle cx="${cx + buildHalf + 4.5}" cy="${hipY + 14}" r="4.6" fill="${skin}"/>
    ${torso}${pattern}${uniformStripe}${coat}
    <circle cx="${cx}" cy="${headCy}" r="${headR}" fill="${skin}"/>
    ${hairShape}${hat}
    <circle cx="${cx - 5.5}" cy="${headCy + 2}" r="1.7" fill="#263238"/>
    <circle cx="${cx + 5.5}" cy="${headCy + 2}" r="1.7" fill="#263238"/>
    <path d="M ${cx - 4} ${headCy + 8} Q ${cx} ${headCy + 11} ${cx + 4} ${headCy + 8}" stroke="#263238" stroke-width="1.6" fill="none" stroke-linecap="round"/>
    ${glasses}
  </svg>`;
}

// --- Esqueletos incrementais ------------------------------------------------

function needBarSkeleton(label: string, bind: string): string {
  return `<div class="need-row"><span>${escapeHtml(label)}</span>
    <span class="progress" data-bar="${bind}" role="progressbar" aria-label="${escapeHtml(label)}"
      aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><span style="width:0%"></span></span>
    <strong data-bar-value="${bind}">–</strong></div>`;
}

function row(label: string, bind: string, options: { html?: boolean; show?: string } = {}): string {
  return `<div class="card-row" ${options.show ? `data-show="${options.show}"` : ""}>
    <dt>${escapeHtml(label)}</dt>
    <dd data-bind${options.html ? "-html" : ""}="${bind}"></dd></div>`;
}

function headSkeleton(kindLabel: string, portrait = false): string {
  return `<div class="inspector-head">
    ${portrait ? `<div class="inspector-portrait" data-portrait></div>` : ""}
    <div class="inspector-title">
      <span class="result-type">${escapeHtml(kindLabel)}</span>
      <h2 data-bind="title"></h2>
      <span class="muted" data-bind="subtitle"></span>
    </div>
    <button type="button" class="chip inspector-close" data-close-panel aria-label="Fechar inspetor">✕</button>
  </div>
  <p class="card-cause inspector-now" data-bind="now"></p>`;
}

const actionsSkeleton = (extra = "") => `<div class="card-actions">
  <button type="button" class="chip" data-fly-selection>Ir até</button>
  ${extra}
  <button type="button" class="chip" data-close-panel>Fechar</button>
</div>`;

export function inspectorSkeletonHtml(selection: Selection): string {
  switch (selection.type) {
    case "resident":
      return `<div class="inspector" data-inspector="resident">
        ${headSkeleton("Pessoa", true)}
        <div class="decision-box">
          <h4 class="card-subtitle">Decisão atual explicada</h4>
          <p class="decision-headline" data-bind="decision-headline"></p>
          <p class="muted" data-bind="decision-explanation"></p>
        </div>
        <h4 class="card-subtitle">Necessidades</h4>
        ${needBarSkeleton("Felicidade", "happiness")}
        ${needBarSkeleton("Saúde", "health")}
        ${needBarSkeleton("Energia", "energy")}
        ${needBarSkeleton("Fome", "hunger")}
        ${needBarSkeleton("Diversão", "fun")}
        ${needBarSkeleton("Social", "social")}
        <h4 class="card-subtitle">Detalhes</h4>
        <dl class="card-rows">
          ${row("Dinheiro", "money")}
          ${row("Trabalho/escola", "work", { html: true })}
          ${row("Habilidades", "skills")}
          ${row("Casa/família", "home", { html: true })}
          ${row("Parceiro(a)", "partner", { html: true, show: "partner" })}
          ${row("Filho(a) de", "parents", { html: true, show: "parents" })}
          ${row("Filhos", "children", { html: true, show: "children" })}
          ${row("Roupa", "outfit")}
          ${row("Carregando", "carrying", { show: "carrying" })}
          ${row("Personalidade", "personality")}
          ${row("Prova/candidatura", "exam", { show: "exam" })}
        </dl>
        <h4 class="card-subtitle">Quem mora com ela</h4>
        <div data-list="household"></div>
        ${actionsSkeleton(`
          <button type="button" class="chip" data-follow="${escapeHtml(selection.id)}" data-show="follow-start">Seguir (F)</button>
          <button type="button" class="chip chip-active" data-stop-follow data-show="follow-stop">Parar de seguir</button>
          <button type="button" class="chip" data-bind-attr="family-button">Ver família</button>`)}
        <p class="empty-note">Motivo derivado de destino, necessidades e dinheiro registrados — a simulação não guarda o sorteio da decisão.</p>
      </div>`;
    case "factory":
      return `<div class="inspector" data-inspector="factory">
        ${headSkeleton("Empresa/serviço")}
        <div data-list="shortages"></div>
        <h4 class="card-subtitle">Contas e reputação</h4>
        ${needBarSkeleton("Reputação", "reputation")}
        <dl class="card-rows">
          ${row("Caixa", "money")}
          ${row("Receita / despesa", "revenue")}
          ${row("Folha paga", "payroll")}
          ${row("Produzido (total)", "produced")}
          ${row("Postos", "posts")}
          ${row("Endereço", "address")}
          ${row("Obra aqui", "project", { html: true, show: "project" })}
          ${row("Fundo municipal", "fund", { show: "fund" })}
        </dl>
        <h4 class="card-subtitle">Estoque</h4>
        <div data-list="inventory"></div>
        <h4 class="card-subtitle">Funcionários</h4>
        <div data-list="staff"></div>
        <h4 class="card-subtitle">Quem está dentro agora</h4>
        <div data-list="inside"></div>
        <h4 class="card-subtitle" data-show="queue-title">Fila agora</h4>
        <div data-list="queue"></div>
        <h4 class="card-subtitle">Postos de trabalho</h4>
        <div data-list="machines"></div>
        ${actionsSkeleton(`<button type="button" class="chip" data-enter-factory="${escapeHtml(selection.id)}">Entrar</button>`)}
      </div>`;
    case "house":
      return `<div class="inspector" data-inspector="house">
        ${headSkeleton("Família/casa")}
        <h4 class="card-subtitle">A casa</h4>
        ${needBarSkeleton("Condição", "condition")}
        <dl class="card-rows">
          ${row("Situação", "tenure")}
          ${row("Valor de mercado", "value")}
          ${row("Moradores/capacidade", "capacity")}
          ${row("Em casa agora", "at-home")}
          ${row("Dinheiro da família", "money")}
          ${row("Semana da família", "week")}
          ${row("Reforma/obra", "works", { html: true, show: "works" })}
          ${row("Demanda da família", "demand", { show: "demand" })}
        </dl>
        <h4 class="card-subtitle">Moradores</h4>
        <div data-list="household"></div>
        ${actionsSkeleton()}
      </div>`;
    case "building":
      return `<div class="inspector" data-inspector="building">
        ${headSkeleton("Serviço")}
        <dl class="card-rows">
          ${row("Entregue", "delivered")}
          ${row("Endereço", "address")}
          ${row("Matérias/professores", "subjects", { html: true, show: "subjects" })}
          ${row("Formandos", "graduates", { show: "graduates" })}
        </dl>
        <h4 class="card-subtitle">Quem está dentro agora</h4>
        <div data-list="inside"></div>
        ${actionsSkeleton()}
        <p class="empty-note">Prédio entregue por obra da cidade; sem caixa/estoque próprios registrados (o serviço vive das pessoas).</p>
      </div>`;
    case "project":
      return `<div class="inspector" data-inspector="project">
        ${headSkeleton("Obra/lote")}
        ${needBarSkeleton("Progresso", "progress")}
        <dl class="card-rows">
          ${row("Etapa", "stage")}
          ${row("Material da etapa", "material-stage")}
          ${row("Material total", "material-total")}
          ${row("Falta", "material-missing")}
          ${row("Pedreiro", "builder", { html: true })}
          ${row("Quem patrocina", "sponsor", { html: true })}
          ${row("Demanda", "demand")}
          ${row("Começou", "started")}
          ${row("Previsão", "forecast")}
          ${row("Endereço do lote", "address")}
        </dl>
        ${actionsSkeleton()}
      </div>`;
    case "lot":
      return `<div class="inspector" data-inspector="lot">
        ${headSkeleton("Lote")}
        <dl class="card-rows">
          ${row("Endereço", "address")}
          ${row("Tamanho/uso", "size")}
          ${row("Demandas aguardando", "demands")}
        </dl>
        <h4 class="card-subtitle">Quem está por perto agora</h4>
        <div data-list="nearby"></div>
        ${actionsSkeleton()}
      </div>`;
    case "place":
      return `<div class="inspector" data-inspector="place">
        ${headSkeleton(selection.kind === "praca" ? "Praça" : selection.kind === "rua" ? "Rua" : "Lugar")}
        <dl class="card-rows">
          ${row("O que acontece aqui", "happening")}
        </dl>
        <h4 class="card-subtitle" data-show="buildings-title">Casas e prédios da rua</h4>
        <div data-list="buildings"></div>
        <h4 class="card-subtitle">Quem está aqui agora</h4>
        <div data-list="here"></div>
        ${actionsSkeleton()}
      </div>`;
  }
}

// --- Preenchimento incremental ----------------------------------------------

interface Bindings {
  text: Map<string, string>;
  html: Map<string, string>;
  bars: Map<string, { value: number; bad: boolean }>;
  lists: Map<string, string>;
  shows: Map<string, boolean>;
  portrait?: string;
  familyHomeId?: string;
}

function residentRow(world: WorldState, index: WorldIndex, resident: Resident, extra = ""): string {
  return `<li><button type="button" class="result-row" data-goto-resident="${escapeHtml(resident.id)}">
    <span class="result-body"><strong>${escapeHtml(resident.name)}</strong>
    <span class="muted">${resident.ageYears} anos · ${escapeHtml(whereLabel(world, index, resident))} · ${escapeHtml(resident.thought)}${extra}</span></span>
  </button></li>`;
}

function residentList(world: WorldState, index: WorldIndex, residents: Resident[], empty: string): string {
  if (!residents.length) return `<p class="empty-note">${escapeHtml(empty)}</p>`;
  return `<ul class="result-list">${residents.map((r) => residentRow(world, index, r)).join("")}</ul>`;
}

function bindingsFor(
  world: WorldState,
  index: WorldIndex,
  selection: Selection,
  followedId: string | undefined,
): Bindings {
  const b: Bindings = {
    text: new Map(), html: new Map(), bars: new Map(), lists: new Map(), shows: new Map(),
  };
  const text = (key: string, value: string) => b.text.set(key, value);
  const html = (key: string, value: string) => b.html.set(key, value);
  const bar = (key: string, value: number, bad = false) =>
    b.bars.set(key, { value: Math.max(0, Math.min(100, Math.round(value))), bad });
  const list = (key: string, value: string) => b.lists.set(key, value);
  const show = (key: string, visible: boolean) => b.shows.set(key, visible);

  if (selection.type === "resident") {
    const resident = index.residentById.get(selection.id);
    if (!resident) {
      text("title", "Pessoa não encontrada");
      text("subtitle", "");
      text("now", "");
      return b;
    }
    b.portrait = portraitSvg(resident);
    b.familyHomeId = resident.homeId;
    text("title", resident.name);
    if (!resident.alive) {
      text("subtitle", `morreu${resident.deathDay ? ` no dia ${resident.deathDay}` : ""}${resident.causeOfDeath ? ` (${resident.causeOfDeath})` : ""} aos ${resident.ageYears} anos`);
      text("now", "Registro de história da cidade.");
      text("decision-headline", "—");
      text("decision-explanation", "Quem morreu fica no save como história; a família continua na casa.");
    } else {
      const decision = decisionFor(world, index, resident);
      text("subtitle", `${resident.ageYears} anos · ${stageForAge(resident.ageYears)} · ${whereLabel(world, index, resident)}`);
      text("now", `Agora: ${STATE_LABELS[resident.state]} — “${resident.thought}”`);
      text("decision-headline", decision.headline);
      text("decision-explanation", decision.explanation);
    }
    bar("happiness", resident.happiness, resident.happiness < 40);
    bar("health", resident.health, resident.health < 40);
    bar("energy", resident.needs.energy, resident.needs.energy < 25);
    // Fome é o inverso da saciedade registrada (needs.hunger alto = saciada).
    bar("hunger", 100 - resident.needs.hunger, resident.needs.hunger < 35);
    bar("fun", resident.needs.fun, resident.needs.fun < 25);
    bar("social", resident.needs.social, resident.needs.social < 25);

    const job = resident.jobFactoryId ? index.factoryById.get(resident.jobFactoryId) : undefined;
    const named = namedProfessionFor(resident);
    const education = resident.educationLevel === "concluido" ? "estudos concluídos"
      : resident.educationLevel === "medio" ? "ensino médio"
      : resident.educationLevel === "fundamental" ? "ensino fundamental"
      : "sem escola ainda";
    const higher = isHigherEdCompleted(resident.higherTrack, resident.higherDays)
      ? (resident.higherTrack === "tecnico" ? "curso técnico concluído" : "faculdade concluída")
      : isEnrolledHigherEd(resident)
        ? `${resident.higherTrack === "tecnico" ? "cursando técnico" : "cursando faculdade"}${resident.higherSubject ? ` (${COLLEGE_SUBJECT_LABELS[resident.higherSubject]})` : ""}`
        : "";
    const workHtml = job
      ? `<button type="button" class="linklike" data-goto-factory="${escapeHtml(job.id)}">${escapeHtml(job.name)}</button>
         · ${named ? `${NAMED_PROFESSION_LABELS[named]} · ` : ""}${PROFESSION_LABELS[resident.profession]}
         · turno ${SHIFT_LABELS[resident.shift]} · desempenho ${resident.performance}/100
         ${resident.performanceWarnings ? ` · ${resident.performanceWarnings} advertência(s)` : ""}`
      : isSchoolAge(resident.ageYears)
        ? `escola · ${education} · ${resident.educationDays} dia(s) letivos`
        : isRetired(resident.ageYears)
          ? `aposentado(a) · ${education}${higher ? ` · ${higher}` : ""}`
          : canWork(resident.ageYears)
            ? `desempregado(a) · ${education}${higher ? ` · ${higher}` : ""}`
            : `sem trabalho (idade) · ${education}`;
    html("work", workHtml);
    text("money", `${money(resident.money)}${job ? ` · salário ${money(resident.wagePerHour)}/h` : ""} · família ${money(familyMoneyFor(world, resident.homeId))}`);
    text("skills", resident.skills.length
      ? resident.skills.map((skill) => SKILL_LABELS[skill]).join(" · ")
      : "nenhuma habilidade registrada");
    html("home", `<button type="button" class="linklike" data-goto-house="${escapeHtml(resident.homeId)}">${escapeHtml(addressOf(resident.homeId))}</button>`);
    const partner = resident.partnerId ? index.residentById.get(resident.partnerId) : undefined;
    show("partner", Boolean(partner));
    if (partner) {
      html("partner", `<button type="button" class="linklike" data-goto-resident="${escapeHtml(partner.id)}">${escapeHtml(partner.name)}</button>`);
    }
    const parents = resident.parentIds
      .map((id) => index.residentById.get(id))
      .filter((entry): entry is Resident => Boolean(entry));
    show("parents", parents.length > 0);
    if (parents.length) {
      html("parents", parents.map((parent) =>
        `<button type="button" class="linklike" data-goto-resident="${escapeHtml(parent.id)}">${escapeHtml(parent.name)}</button>`).join(" e "));
    }
    const children = index.aliveResidents.filter((entry) => entry.parentIds.includes(resident.id));
    show("children", children.length > 0);
    if (children.length) {
      html("children", children.map((child) =>
        `<button type="button" class="linklike" data-goto-resident="${escapeHtml(child.id)}">${escapeHtml(child.name)}</button>`).join(", "));
    }
    const outfit = resident.outfit;
    const appearance = resident.appearance ?? appearanceForId(resident.id);
    text("outfit", `${outfit.topKind} + ${outfit.bottomKind} + ${outfit.shoeKind}`
      + `${outfit.coat !== "nenhum" ? ` + ${outfit.coat}` : ""}${outfit.hat !== "nenhum" ? ` + ${outfit.hat}` : ""}`
      + ` · ${OUTFIT_STYLE_LABELS[outfit.style]} (${outfit.quality})`
      + ` · cabelo ${HAIRCUT_LABELS[appearance.haircut]}, porte ${BUILD_LABELS[appearance.build]}`
      + ` · desgaste ${outfit.wearDays}/${outfitDurabilityDays(outfit.quality)} dias${outfitNeedsReplacement(outfit) ? " — gasta, pede troca" : ""}`);
    show("carrying", Boolean(resident.carrying));
    if (resident.carrying) {
      const target = resident.haulTargetId
        ? index.factoryById.get(resident.haulTargetId)?.name ?? resident.haulTargetId
        : undefined;
      text("carrying", `${resident.carrying.amount} ${itemNames[resident.carrying.item]}${target ? ` → ${target}` : ""}`);
    }
    const p = resident.personality;
    text("personality", `diligência ${Math.round(p.diligence * 100)} · preguiça ${Math.round(p.laziness * 100)}`
      + ` · sociabilidade ${Math.round(p.sociability * 100)} · ambição ${Math.round(p.ambition * 100)}`
      + ` · dorme ~${hourLabel(p.sleepHour)}, acorda ~${hourLabel(p.wakeHour)}`);
    const examRelevant = canWork(resident.ageYears) && !job;
    show("exam", examRelevant);
    if (examRelevant) {
      text("exam", resident.examAttempts
        ? `${resident.examAttempts} prova(s), última nota ${resident.lastExamScore}`
          + `${world.day < resident.examCooldownUntilDay ? ` · pode tentar de novo no dia ${resident.examCooldownUntilDay}` : " · pode se candidatar"}`
        : "nunca fez prova de candidatura");
    }
    const household = (index.residentsByHomeId.get(resident.homeId) ?? [])
      .filter((entry) => entry.id !== resident.id);
    list("household", residentList(world, index, household, "Mora sozinho(a) agora."));
    show("follow-start", followedId !== resident.id && resident.alive);
    show("follow-stop", followedId === resident.id);
    return b;
  }

  if (selection.type === "factory") {
    const factory = index.factoryById.get(selection.id);
    if (!factory) {
      text("title", "Empresa não encontrada");
      return b;
    }
    const staff = index.staffByFactoryId.get(factory.id) ?? [];
    const qualified = staff.filter(
      (entry) => meetsProfessionRequirement(entry.profession, factory.requiredProfession),
    ).length;
    const vacancies = Math.max(0, factory.machines.length - qualified);
    const inside = index.aliveResidents.filter((entry) => entry.insideId === factory.id);
    const queue = index.aliveResidents
      .filter((entry) => entry.queueBuildingId === factory.id)
      .sort((a, z) => (a.queueSlot ?? 0) - (z.queueSlot ?? 0));
    const shortages = (world.economy?.shortages ?? []).filter((s) => s.factoryId === factory.id);
    text("title", factory.name);
    text("subtitle", `${factory.status} · exige ${PROFESSION_LABELS[factory.requiredProfession]}+ · ${staff.length} funcionário(s)`);
    text("now", shortages.length
      ? `Parada por escassez: falta ${shortages.map((s) => itemNames[s.item]).join(", ")}.`
      : `${inside.length} pessoa(s) dentro agora${queue.length ? ` · ${queue.length} na fila` : ""}${vacancies ? ` · ${vacancies} vaga(s) aberta(s)` : ""}.`);
    list("shortages", shortages.map((s) =>
      `<p class="card-cause">Falta ${escapeHtml(itemNames[s.item])} desde o dia ${s.sinceDay} (há ${world.day - s.sinceDay} dia(s)): ${escapeHtml(s.cause)}</p>`).join(""));
    bar("reputation", factory.reputation, factory.reputation < 35);
    text("money", money(factory.money));
    text("revenue", `${money(factory.revenueTotal)} / ${money(factory.expensesTotal)} (saldo ${money(factory.revenueTotal - factory.expensesTotal)})`);
    text("payroll", money(factory.payrollTotal ?? 0));
    text("produced", `${factory.producedTotal} unidade(s)`);
    text("posts", `${factory.machines.length} posto(s) · ${qualified} ocupado(s) por quem atende a profissão · ${vacancies} vaga(s) · ${factory.workersPresent} presente(s)`);
    text("address", lotById(factory.id) ? lotAddress(factory.id) : "sítio de recurso fora do núcleo");
    const project = (world.growth?.projects ?? []).find(
      (entry) => entry.lotId === factory.id && entry.stageIndex < 4,
    );
    show("project", Boolean(project));
    if (project) {
      html("project", `<button type="button" class="linklike" data-goto-project="${escapeHtml(project.id)}">obra de ${escapeHtml(PROJECT_SPECS[project.kind].label)} · ${PROJECT_STAGE_LABELS[projectStageFor(project)]} ${projectProgressFor(project)}%</button>`);
    }
    const isPublic = isPublicServiceFactory(factory.id);
    show("fund", isPublic);
    if (isPublic) {
      text("fund", `serviço público · fundo ${money(world.economy?.municipalFund ?? 0)} · subsídios pagos ${money(world.economy?.publicSubsidyTotal ?? 0)}`);
    }
    const shortageItems = new Set(shortages.map((s) => s.item));
    const inventoryEntries = (Object.entries(factory.inventory) as Array<[ItemId, number]>)
      .filter(([item, amount]) => amount > 0 || shortageItems.has(item))
      .sort((a, z) => z[1] - a[1]);
    list("inventory", inventoryEntries.length
      ? inventoryEntries.map(([item, amount]) => {
          const price = world.economy?.prices[item]
            ?? priceForItem(item, amount, world.economy?.weeklySales[item] ?? 0);
          const width = Math.min(100, (amount / 20) * 100);
          return `<div class="need-row"><span>${escapeHtml(itemNames[item])}</span>
            <span class="progress${amount <= 2 ? " progress-bad" : ""}" role="progressbar"
              aria-label="Estoque de ${escapeHtml(itemNames[item])}" aria-valuenow="${amount}" aria-valuemin="0" aria-valuemax="20">
              <span style="width:${width}%"></span></span>
            <strong>${amount}</strong></div>
            <p class="empty-note stock-note">preço hoje ${money(price)} · barra cheia = 20 un</p>`;
        }).join("")
      : `<p class="empty-note">Estoque vazio.</p>`);
    list("staff", staff.length
      ? `<ul class="result-list">${staff.map((entry) => residentRow(world, index, entry,
          ` · ${PROFESSION_LABELS[entry.profession]} · turno ${SHIFT_LABELS[entry.shift]} · desempenho ${entry.performance}/100`)).join("")}</ul>`
      : `<p class="empty-note">Sem funcionários — ${vacancies} vaga(s) esperando gente qualificada.</p>`);
    list("inside", residentList(world, index, inside, "Ninguém dentro agora."));
    show("queue-title", queue.length > 0);
    list("queue", queue.length ? residentList(world, index, queue, "") : "");
    list("machines", factory.machines.length
      ? factory.machines.map((machine) => `<div class="need-row"><span>${escapeHtml(machine.name)}</span>
          <span class="progress" role="progressbar" aria-label="${escapeHtml(machine.name)}"
            aria-valuenow="${Math.round(machine.progress)}" aria-valuemin="0" aria-valuemax="100">
            <span style="width:${Math.max(0, Math.min(100, machine.progress))}%"></span></span>
          <strong>${Math.round(machine.progress)}%</strong></div>
          <p class="empty-note stock-note">nível ${machine.level} · ${escapeHtml(machine.status)}</p>`).join("")
      : `<p class="empty-note">Sem postos registrados.</p>`);
    return b;
  }

  if (selection.type === "house") {
    const house = index.houseById.get(selection.id);
    const household = index.residentsByHomeId.get(selection.id) ?? [];
    const lot = houseLotById(selection.id);
    text("title", addressOf(selection.id));
    text("subtitle", `${household.length} morador(es)${house ? ` · condição ${Math.round(house.condition)}/100 (${houseBandFor(house.condition)})` : ""}`);
    const atHome = household.filter((entry) => entry.location === "home");
    text("now", household.length
      ? `${atHome.length} em casa agora (${atHome.map((r) => r.name).join(", ") || "ninguém"}); ${household.length - atHome.length} fora.`
      : "Casa livre agora.");
    bar("condition", house?.condition ?? 0, (house?.condition ?? 100) <= RENOVATION_THRESHOLD);
    const owner = house?.ownerId ? index.residentById.get(house.ownerId) : undefined;
    text("tenure", !house
      ? "sem registro de conservação"
      : owner
        ? `casa própria de ${owner.name}${(house.installmentsLeft ?? 0) > 0
            ? ` · financiamento: faltam ${house.installmentsLeft} parcela(s) de ${money(house.monthlyInstallment)} (${money(house.financedTotal)} no total${house.financingArrears > 0 ? `, atraso ${money(house.financingArrears)}` : ""})`
            : " · quitada"}`
        : `alugada · ${money(monthlyRentFor(house.condition, house.floors ?? 1))}/mês`
          + `${house.rentArrears > 0 ? ` · atraso ${money(house.rentArrears)}` : " · sem atraso"}`
          + ` · já pago ${money(house.rentPaidTotal)}`
          + `${house.kind === "condominium" ? ` · condomínio ${money(condoFeeFor(house.kind))}/mês${house.condoArrears > 0 ? ` (atraso ${money(house.condoArrears)})` : ""}` : ""}`);
    text("value", house
      ? `${money(houseValueFor(house.condition, house.floors ?? 1, 1))} (tabela por condição/andares, sem fator do terreno)`
      : "—");
    text("capacity", house
      ? `${household.length} de ${houseCapacityFor(house)} · ${house.floors ?? 1} andar(es)${lot ? ` · lote ${lot.w}×${lot.d} m` : ""}`
      : `${household.length} morador(es)`);
    text("at-home", atHome.length ? atHome.map((r) => r.name).join(", ") : "ninguém");
    text("money", money(familyMoneyFor(world, selection.id)));
    const book = world.economy?.weeklyFamily[selection.id];
    text("week", book
      ? `entrou ${money(book.income)} · saiu ${money(book.expenses)} · saldo ${money(book.income - book.expenses)}`
      : "sem movimento registrado nesta semana");
    const project = (world.growth?.projects ?? []).find(
      (entry) => (entry.houseId === selection.id || entry.lotId === selection.id) && entry.stageIndex < 4,
    );
    const renovating = house && house.renovationStartedDay > 0 && house.renovationProgress < 100;
    const building = house && (house.constructionProgress ?? 100) < 100;
    show("works", Boolean(project || renovating || building));
    if (project) {
      html("works", `<button type="button" class="linklike" data-goto-project="${escapeHtml(project.id)}">obra em andamento · ${PROJECT_STAGE_LABELS[projectStageFor(project)]} ${projectProgressFor(project)}%</button>`);
    } else if (renovating && house) {
      const builder = house.renovationBuilderId
        ? index.residentById.get(house.renovationBuilderId)
        : undefined;
      html("works", `reforma ${Math.round(house.renovationProgress)}% · material ${house.renovationMaterialMetal} metal + ${house.renovationMaterialComponents} componentes`
        + `${builder ? ` · pedreiro: <button type="button" class="linklike" data-goto-resident="${escapeHtml(builder.id)}">${escapeHtml(builder.name)}</button>` : " · sem pedreiro da casa (diarista de fora)"}`);
    } else if (building && house) {
      html("works", `construção ${Math.round(house.constructionProgress)}% desde o dia ${house.constructionStartedDay}`);
    }
    const demand = (world.growth?.demands ?? []).find(
      (entry) => entry.familyHomeId === selection.id && entry.status !== "atendida",
    );
    show("demand", Boolean(demand));
    if (demand) {
      text("demand", `${demand.label} — ${demand.detail} (desde o dia ${demand.sinceDay}, ${demand.status})`);
    }
    list("household", residentList(world, index, household, "Ninguém mora aqui agora."));
    return b;
  }

  if (selection.type === "building") {
    const building = (world.growth?.buildings ?? []).find((entry) => entry.id === selection.id);
    if (!building) {
      text("title", "Prédio não encontrado");
      return b;
    }
    const inside = index.aliveResidents.filter((entry) => entry.insideId === building.id);
    text("title", building.name);
    text("subtitle", `${PROJECT_SPECS[building.kind].label} entregue pela cidade`);
    text("now", `${inside.length} pessoa(s) dentro agora.`);
    text("delivered", `dia ${building.deliveredDay} (há ${world.day - building.deliveredDay} dia(s))`);
    text("address", lotAddress(building.lotId));
    const isCollege = building.kind === "faculdade";
    show("subjects", isCollege);
    show("graduates", isCollege);
    if (isCollege) {
      const teachers = world.growth?.college.teachers ?? {};
      html("subjects", (Object.keys(COLLEGE_SUBJECT_LABELS) as Array<keyof typeof COLLEGE_SUBJECT_LABELS>)
        .map((subject) => {
          const teacherId = teachers[subject];
          const teacher = teacherId ? index.residentById.get(teacherId) : undefined;
          return teacher
            ? `${COLLEGE_SUBJECT_LABELS[subject]}: <button type="button" class="linklike" data-goto-resident="${escapeHtml(teacher.id)}">${escapeHtml(teacher.name)}</button>`
            : `${COLLEGE_SUBJECT_LABELS[subject]}: aguardando professor`;
        }).join(" · "));
      text("graduates", `${Object.keys(world.growth?.college.graduates ?? {}).length} formando(s) registrados`);
    }
    list("inside", residentList(world, index, inside, "Ninguém dentro agora."));
    return b;
  }

  if (selection.type === "project") {
    const project = (world.growth?.projects ?? []).find((entry) => entry.id === selection.id);
    if (!project) {
      text("title", "Obra não encontrada");
      return b;
    }
    const spec = PROJECT_SPECS[project.kind];
    const stage = projectStageFor(project);
    const progress = projectProgressFor(project);
    const stageIndex = Math.min(project.stageIndex, spec.stageMaterials.length - 1);
    const neededThroughStage = spec.stageMaterials
      .slice(0, stageIndex + 1)
      .reduce((acc, entry) => ({
        madeira: acc.madeira + entry.madeira, pedra: acc.pedra + entry.pedra,
      }), { madeira: 0, pedra: 0 });
    const missingStage = {
      madeira: Math.max(0, neededThroughStage.madeira - project.materialPaid.madeira),
      pedra: Math.max(0, neededThroughStage.pedra - project.materialPaid.pedra),
    };
    const missingTotal = {
      madeira: Math.max(0, spec.material.madeira - project.materialPaid.madeira),
      pedra: Math.max(0, spec.material.pedra - project.materialPaid.pedra),
    };
    const workedDays = spec.stageDays
      .slice(0, project.stageIndex)
      .reduce((sum, days) => sum + days, 0)
      + Math.min(project.daysWorkedThisStage, spec.stageDays[stageIndex] ?? 0);
    const remainingDays = Math.max(0, projectDurationFor(project.kind) - workedDays);
    text("title", project.kind === "casa"
      ? `Obra: casa nova${project.houseId ? ` (${project.houseId})` : ""}`
      : `Obra: ${spec.label}`);
    text("subtitle", `${PROJECT_STAGE_LABELS[stage]} · ${progress}%${project.stalledReason ? ` · parada: ${project.stalledReason}` : ""}`);
    text("now", project.stalledReason
      ? `Parada agora: ${project.stalledReason}.`
      : `Em andamento: etapa de ${PROJECT_STAGE_LABELS[stage]}, dia ${project.daysWorkedThisStage} de ${spec.stageDays[stageIndex]} da etapa.`);
    bar("progress", progress, Boolean(project.stalledReason));
    text("stage", `${PROJECT_STAGE_LABELS[stage]} (etapa ${Math.min(project.stageIndex + 1, 4)} de 4) · ${project.daysWorkedThisStage}/${spec.stageDays[stageIndex]} dia(s) de pedreiro nesta etapa`);
    text("material-stage", `comprado ${project.materialPaid.madeira} madeira + ${project.materialPaid.pedra} pedra · a etapa pede até aqui ${neededThroughStage.madeira} + ${neededThroughStage.pedra}`);
    text("material-total", `${spec.material.madeira} madeira + ${spec.material.pedra} pedra no total`);
    text("material-missing", missingStage.madeira + missingStage.pedra > 0
      ? `para esta etapa: ${missingStage.madeira} madeira + ${missingStage.pedra} pedra (total da obra: ${missingTotal.madeira} + ${missingTotal.pedra})`
      : `nada para esta etapa (total restante: ${missingTotal.madeira} madeira + ${missingTotal.pedra} pedra)`);
    const builder = project.builderId ? index.residentById.get(project.builderId) : undefined;
    html("builder", builder
      ? `<button type="button" class="linklike" data-goto-resident="${escapeHtml(builder.id)}">${escapeHtml(builder.name)}</button> · ${escapeHtml(whereLabel(world, index, builder))}`
      : "sem pedreiro designado (falta adulto com alvenaria livre)");
    html("sponsor", project.sponsorHomeId
      ? `<button type="button" class="linklike" data-goto-house="${escapeHtml(project.sponsorHomeId)}">família da ${escapeHtml(addressOf(project.sponsorHomeId))}</button>`
      : "sem patrocinador ainda");
    const demand = (world.growth?.demands ?? []).find((entry) => entry.id === project.demandId);
    text("demand", demand
      ? `${demand.label} — ${demand.detail} (desde o dia ${demand.sinceDay})`
      : "demanda original já atendida/arquivada");
    text("started", `dia ${project.startedDay} (há ${world.day - project.startedDay} dia(s))`);
    text("forecast", project.stalledReason
      ? `sem previsão enquanto estiver parada (${project.stalledReason}); depois de destravar, faltam ~${remainingDays} dia(s) de pedreiro`
      : remainingDays === 0
        ? "pronta para entregar"
        : `~${remainingDays} dia(s) de pedreiro — por volta do dia ${world.day + remainingDays}, se trabalhar todo dia`);
    text("address", lotAddress(project.lotId));
    return b;
  }

  if (selection.type === "lot") {
    const lot = lotById(selection.id);
    if (!lot) {
      text("title", "Lote não encontrado");
      return b;
    }
    const nearby = index.aliveResidents.filter((entry) => {
      if (!(entry.location === "city" || entry.location === "plaza")) return false;
      return Math.hypot(entry.position.x - lot.x, entry.position.z - lot.z) <= 25;
    });
    const waiting = (world.growth?.demands ?? []).filter((entry) => entry.status !== "atendida");
    text("title", "Terreno baldio");
    text("subtitle", lotAddress(lot.id));
    text("now", "Lote reservado para o crescimento da cidade — nada construído aqui ainda.");
    text("address", lotAddress(lot.id));
    text("size", `${lot.w}×${lot.d} m · uso ${lot.use} · porta para ${lot.facing}`);
    text("demands", waiting.length
      ? `${waiting.length} demanda(s) aguardando (${waiting.map((d) => d.label).join(", ")})`
      : "nenhuma demanda aguardando");
    list("nearby", residentList(world, index, nearby.slice(0, 8), "Ninguém por perto agora."));
    return b;
  }

  // place: praça, rua ou lugar genérico da busca/evento
  const isPlaza = selection.kind === "praca";
  const street = selection.streetId ? streetById(selection.streetId) : undefined;
  const here = index.aliveResidents.filter((entry) => {
    if (!(entry.location === "city" || entry.location === "plaza")) return false;
    if (isPlaza) {
      return entry.location === "plaza"
        || (Math.abs(entry.position.x - cityLayout.plaza.x) <= cityLayout.plaza.w / 2
          && Math.abs(entry.position.z - cityLayout.plaza.z) <= cityLayout.plaza.d / 2);
    }
    if (street) {
      const offset = street.axis === "x"
        ? Math.abs(entry.position.z - street.at)
        : Math.abs(entry.position.x - street.at);
      const along = street.axis === "x" ? entry.position.x : entry.position.z;
      return offset <= STREET_HALF_CORRIDOR_M && along >= street.from && along <= street.to;
    }
    return Math.hypot(entry.position.x - selection.x, entry.position.z - selection.z) <= 25;
  });
  text("title", selection.label);
  text("subtitle", isPlaza
    ? "praça central de 40×30 m, com fonte e caminhos"
    : street
      ? `rua ${street.axis === "x" ? "leste–oeste" : "norte–sul"} da grade`
      : "lugar da cidade");
  const relaxing = here.filter((entry) => entry.state === "leisure").length;
  const socializing = here.filter((entry) => entry.state === "socializing").length;
  const walking = here.filter((entry) => entry.state === "walking").length;
  const queuing = here.filter((entry) => entry.state === "waiting").length;
  text("now", here.length
    ? `${here.length} pessoa(s) aqui agora${walking ? ` · ${walking} de passagem` : ""}${queuing ? ` · ${queuing} em fila` : ""}.`
    : "Ninguém aqui agora.");
  text("happening", isPlaza
    ? `relaxar e conversar: ${relaxing} relaxando, ${socializing} conversando agora`
    : street
      ? `circulação a pé entre casas e prédios: ${walking} andando, ${queuing} em fila agora`
      : `${here.length} pessoa(s) por perto agora`);
  const streetLots = street ? lots.filter((lot) => lot.street === street.id && lot.use !== "vazio") : [];
  show("buildings-title", streetLots.length > 0);
  list("buildings", streetLots.length
    ? `<ul class="result-list">${streetLots.map((lot) => {
        const factory = index.factoryById.get(lot.id);
        const building = (world.growth?.buildings ?? []).find((entry) => entry.lotId === lot.id);
        const attrs = factory
          ? `data-goto-factory="${escapeHtml(factory.id)}"`
          : building
            ? `data-goto-building="${escapeHtml(building.id)}"`
            : `data-goto-house="${escapeHtml(lot.id)}"`;
        const label = factory?.name ?? building?.name ?? lot.name ?? addressOf(lot.id);
        return `<li><button type="button" class="result-row" ${attrs}>
          <span class="result-body"><strong>${escapeHtml(label)}</strong>
          <span class="muted">número ${lot.number} · ${escapeHtml(lot.use)}</span></span>
        </button></li>`;
      }).join("")}</ul>`
    : "");
  list("here", residentList(world, index, here.slice(0, 10), "Ninguém aqui agora."));
  return b;
}

/**
 * Aplica os valores no esqueleto sem reconstruir o painel: texto e
 * barras só mudam se o valor mudou; lista só é substituída se o HTML
 * dela mudou (com foco restaurado no mesmo botão, se ele estava lá).
 */
export function updateInspector(
  root: HTMLElement,
  world: WorldState,
  index: WorldIndex,
  selection: Selection,
  followedId: string | undefined,
): void {
  const bindings = bindingsFor(world, index, selection, followedId);
  for (const node of root.querySelectorAll<HTMLElement>("[data-bind]")) {
    const value = bindings.text.get(node.dataset.bind ?? "");
    if (value !== undefined && node.textContent !== value) node.textContent = value;
  }
  for (const node of root.querySelectorAll<HTMLElement>("[data-bind-html]")) {
    const value = bindings.html.get(node.dataset.bindHtml ?? "");
    if (value !== undefined && node.innerHTML !== value) node.innerHTML = value;
  }
  for (const node of root.querySelectorAll<HTMLElement>("[data-bar]")) {
    const entry = bindings.bars.get(node.dataset.bar ?? "");
    if (!entry) continue;
    const fill = node.firstElementChild as HTMLElement | null;
    const width = `${entry.value}%`;
    if (fill && fill.style.width !== width) fill.style.width = width;
    node.classList.toggle("progress-bad", entry.bad);
    if (node.getAttribute("aria-valuenow") !== String(entry.value)) {
      node.setAttribute("aria-valuenow", String(entry.value));
    }
  }
  for (const node of root.querySelectorAll<HTMLElement>("[data-bar-value]")) {
    const entry = bindings.bars.get(node.dataset.barValue ?? "");
    if (entry && node.textContent !== String(entry.value)) {
      node.textContent = String(entry.value);
    }
  }
  for (const node of root.querySelectorAll<HTMLElement>("[data-show]")) {
    const visible = bindings.shows.get(node.dataset.show ?? "");
    if (visible !== undefined) node.hidden = !visible;
  }
  const portraitNode = root.querySelector<HTMLElement>("[data-portrait]");
  if (portraitNode && bindings.portrait && portraitNode.innerHTML !== bindings.portrait) {
    portraitNode.innerHTML = bindings.portrait;
  }
  const familyButton = root.querySelector<HTMLElement>("[data-bind-attr='family-button']");
  if (familyButton && bindings.familyHomeId) {
    familyButton.dataset.gotoHouse = bindings.familyHomeId;
  }
  for (const node of root.querySelectorAll<HTMLElement>("[data-list]")) {
    const value = bindings.lists.get(node.dataset.list ?? "");
    if (value === undefined || node.innerHTML === value) continue;
    const active = document.activeElement as HTMLElement | null;
    const activeKey = active && node.contains(active)
      ? [...active.attributes]
          .filter((attr) => attr.name.startsWith("data-goto-"))
          .map((attr) => `${attr.name}="${attr.value}"`)
          .join("")
      : "";
    node.innerHTML = value;
    if (activeKey) {
      const restored = node.querySelector<HTMLElement>(`[${activeKey}]`);
      restored?.focus();
    }
  }
}
