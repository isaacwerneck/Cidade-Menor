/**
 * Dashboard do observador (Fase H do PLANO-HUD, §3.2, v1.6.0): tela
 * específica que o Isaac abre (resumo de uma linha ou tecla B), com os
 * seis cartões aprovados — pessoas, economia, moradia, trabalho/estudo,
 * história e eventos. Cada cartão: número grande + tendência + frase
 * de causa + ação. Nada de parágrafo, nada de gamificação.
 *
 * Fonte de cada número (nada inventado):
 * - Pessoas: vivos do mundo; nascimentos/mortes do mês derivados de
 *   `birthDay`/`deathDay` dentro do mês do calendário; felicidade média
 *   dos vivos; mini-gráfico da série acumulada no cliente (series.ts —
 *   a simulação não guarda histórico de felicidade); desempregados =
 *   idade de trabalhar sem `jobFactoryId`; atenção = felicidade ou
 *   saúde < 40.
 * - Economia: `economySummaryFor` (shared/economy.ts) — dinheiro total,
 *   fundo municipal, mais vendido da semana, escassezes com causa/dia,
 *   importações e carregadores; preços de `economy.prices` com
 *   tendência do `priceHistory` guardado (30 dias).
 * - Moradia: registros `houses` (ocupada = tem morador vivo; livre =
 *   pronta sem morador), demandas/obras de `growth` via
 *   `growthSummaryFor`, alertas via `alertSummaryFor`.
 * - Trabalho/estudo: vagas = postos (máquinas) menos funcionários que
 *   atendem a profissão exigida, agrupadas por profissão; escola e
 *   faculdade via `growthSummaryFor` + contagens de alunos.
 * - História: `milestones` do save, com data do calendário.
 * - Eventos: `events` (cap 30) classificados em events.ts.
 */
import { itemNames, type WorldState } from "../../../shared/types";
import { dateFromAbsoluteDay, MONTH_NAMES } from "../../../shared/calendar";
import {
  canWork, collegeWaitingLabel, COLLEGE_SUBJECT_LABELS, meetsProfessionRequirement,
  openCollegeSubjects, outfitNeedsReplacement, PROFESSION_LABELS,
} from "../../../shared/life";
import { BASE_PRICES, economySummaryFor } from "../../../shared/economy";
import {
  growthSummaryFor, monthlyRentFor, PROJECT_STAGE_LABELS, RENOVATION_THRESHOLD,
} from "../../../shared/housing";
import { alertSummaryFor } from "../../../shared/mapLayers";
import { cityLayout, houseLotById } from "../../../shared/layout";
import type { WorldIndex } from "./worldIndex";
import type { ClientSeries } from "./series";
import { sparklineSvg, trendArrow } from "./series";
import {
  classifyEvents, escapeHtml, eventFilterChipsHtml, eventListHtml, type EventKind,
} from "./events";
import { attentionReason, attentionResidents, houseLabel } from "./search";

export function money(value: number): string {
  return `R$ ${Math.round(value).toLocaleString("pt-BR")}`;
}

function card(
  title: string,
  trend: string,
  big: string,
  cause: string,
  body: string,
): string {
  return `<article class="card" aria-label="Cartão ${escapeHtml(title)}">
    <header class="card-head"><h3>${escapeHtml(title)}</h3>
      ${trend ? `<span class="card-trend">${escapeHtml(trend)}</span>` : ""}</header>
    <div class="card-big">${big}</div>
    ${cause ? `<p class="card-cause">${cause}</p>` : ""}
    ${body}
  </article>`;
}

function rows(items: Array<[string, string]>): string {
  if (items.length === 0) return "";
  return `<dl class="card-rows">${items.map(([label, value]) => `
    <div class="card-row"><dt>${escapeHtml(label)}</dt><dd>${value}</dd></div>`).join("")}</dl>`;
}

export interface DashboardState {
  eventFilter: EventKind | "todos";
}

export function dashboardHtml(
  world: WorldState,
  index: WorldIndex,
  series: ClientSeries,
  state: DashboardState,
): string {
  const alive = index.aliveResidents;
  const date = dateFromAbsoluteDay(world.day);
  const monthStartDay = world.day - date.dayOfMonth + 1;
  const birthsThisMonth = world.residents.filter(
    (resident) => resident.birthDay >= monthStartDay && resident.birthDay <= world.day,
  ).length;
  const deathsThisMonth = world.residents.filter(
    (resident) => resident.deathDay !== undefined
      && resident.deathDay >= monthStartDay && resident.deathDay <= world.day,
  ).length;
  const avgHappiness = alive.length
    ? Math.round(alive.reduce((sum, resident) => sum + resident.happiness, 0) / alive.length)
    : 0;
  const unemployed = alive.filter(
    (resident) => canWork(resident.ageYears) && resident.jobFactoryId === "",
  );
  const attention = attentionResidents(index);
  const children = alive.filter((resident) => resident.ageYears < 16).length;
  const couples = alive.filter((resident) => resident.partnerId).length / 2;
  const wornOutfits = alive.filter((resident) => outfitNeedsReplacement(resident.outfit)).length;
  const happinessPoints = series.happinessSeries();
  const happinessTrend = series.happinessTrend();

  // --- Cartão Pessoas ---
  const attentionList = attention.length
    ? `<ul class="result-list">${attention.slice(0, 4).map((resident) => `
        <li><button type="button" class="result-row" data-goto-resident="${escapeHtml(resident.id)}">
          <span class="result-type result-type-alert">Atenção</span>
          <span class="result-body"><strong>${escapeHtml(resident.name)}</strong>
          <span class="muted">${escapeHtml(attentionReason(resident))}</span></span>
        </button></li>`).join("")}</ul>`
    : `<p class="empty-note">Ninguém precisando de atenção agora.</p>`;
  const peopleCard = card(
    "Pessoas",
    happinessTrend ? `felicidade ${trendArrow(happinessTrend.delta)} desde o dia ${happinessTrend.sinceDay}` : "",
    `${alive.length} <span>pessoas</span>`,
    attention.length
      ? `${attention.length} precisando de atenção — felicidade ou saúde abaixo de 40.`
      : "Ninguém em risco agora: felicidade e saúde acima de 40 para todos.",
    `
    <div class="card-spark">
      <div><strong>Felicidade média ${avgHappiness}</strong>
      <span class="muted">${happinessPoints.length >= 2
        ? `últimos ${happinessPoints.length} dias observados`
        : "gráfico acumula a partir de hoje (a simulação não guarda o passado)"}</span></div>
      ${sparklineSvg(happinessPoints.map((point) => point.happiness))}
    </div>
    ${rows([
      [`Nascimentos em ${MONTH_NAMES[date.month - 1]}`, String(birthsThisMonth)],
      [`Mortes em ${MONTH_NAMES[date.month - 1]}`, String(deathsThisMonth)],
      ["Crianças e adolescentes", String(children)],
      ["Casais", String(couples)],
      ["Roupas gastas", String(wornOutfits)],
    ])}
    <h4 class="card-subtitle">Quem precisa de atenção</h4>
    ${attentionList}
    <div class="card-actions">
      <button type="button" class="chip" data-map-filter="desempregados">Desempregados no mapa (${unemployed.length})</button>
      ${attention.length ? `<button type="button" class="chip" data-map-filter="atencao">Atenção no mapa (${attention.length})</button>` : ""}
    </div>`,
  );

  // --- Cartão Economia ---
  const economy = economySummaryFor(world);
  const priceHistory = world.economy?.priceHistory ?? [];
  const priceTrend = (item: "pao" | "comida"): string => {
    const today = economy.prices[item] ?? BASE_PRICES[item];
    const past = [...priceHistory].reverse().find((entry) => entry.day <= world.day - 7)
      ?? priceHistory[0];
    if (!past || past.day === world.day) return `base ${money(BASE_PRICES[item])}`;
    const delta = today - past[item];
    if (delta === 0) return `igual há ${world.day - past.day} dia(s)`;
    return `${delta > 0 ? "▲" : "▼"} ${money(Math.abs(delta))} em ${world.day - past.day} dia(s)`;
  };
  const shortageList = economy.shortages.length
    ? `<ul class="result-list">${economy.shortages.map((shortage) => `
        <li><button type="button" class="result-row" data-goto-factory="${escapeHtml(shortage.factoryId)}">
          <span class="result-type result-type-alert">Falta</span>
          <span class="result-body"><strong>${escapeHtml(shortage.factoryName)} sem ${escapeHtml(itemNames[shortage.item])}</strong>
          <span class="muted">desde o dia ${shortage.sinceDay} (há ${world.day - shortage.sinceDay} dia(s)) · ${escapeHtml(shortage.cause)}</span></span>
        </button></li>`).join("")}</ul>`
    : `<p class="empty-note">Nenhuma escassez ativa.</p>`;
  const economyCard = card(
    "Economia",
    economy.topSellerWeek
      ? `mais vendido: ${itemNames[economy.topSellerWeek.item]} (${economy.topSellerWeek.units} na semana)`
      : "nada vendido ainda na semana",
    `${money(economy.totalMoney)} <span>na cidade</span>`,
    economy.shortages.length
      ? `O que está faltando: ${economy.shortages.map((s) => `${itemNames[s.item]} na ${s.factoryName}`).join(", ")}.`
      : "Nada faltando: nenhuma fábrica parada por material.",
    `
    <div class="card-spark">
      <div><strong>Pão ${money(economy.prices.pao ?? BASE_PRICES.pao)}</strong>
      <span class="muted">${escapeHtml(priceTrend("pao"))}</span></div>
      ${sparklineSvg(priceHistory.map((entry) => entry.pao))}
    </div>
    ${rows([
      ["Fundo municipal", `${money(economy.municipalFund)}${economy.lastRepasseAmount !== undefined ? ` · repasse ${money(economy.lastRepasseAmount)}/mês` : ""}`],
      ["Comida", `${money(economy.prices.comida ?? BASE_PRICES.comida)} · ${escapeHtml(priceTrend("comida"))}`],
      ["Entrou de fora / saiu", `${money(economy.externalIn)} / ${money(economy.externalOut)}`],
      ["Importações a caminho", economy.importsInTransit.length
        ? economy.importsInTransit.map((pending) => `${pending.units} ${itemNames[pending.item]} (dia ${pending.arriveDay})`).join(" · ")
        : "nenhuma"],
      ["Buscando material", economy.carriers.length
        ? economy.carriers.map((carrier) => `${carrier.name} → ${carrier.toName}`).join(" · ")
        : "ninguém agora"],
    ])}
    <h4 class="card-subtitle">Escassezes ativas</h4>
    ${shortageList}
    ${economy.carriers.length ? `<div class="card-actions">
      <button type="button" class="chip" data-map-filter="carregando">Carregando no mapa (${economy.carriers.length})</button>
    </div>` : ""}`,
  );

  // --- Cartão Moradia ---
  const houses = world.houses ?? [];
  const builtHouses = houses.filter((house) => (house.constructionProgress ?? 100) >= 100);
  const occupiedHouses = builtHouses.filter((house) => index.residentsByHomeId.has(house.id));
  const freeHouses = builtHouses.length - occupiedHouses.length;
  const families = index.residentsByHomeId.size;
  const growth = world.growth;
  const schoolFactory = index.factoryById.get("escola");
  const studentCount = alive.filter(
    (resident) => resident.educationLevel === "fundamental" || resident.educationLevel === "medio",
  ).length;
  const schoolTeachers = (index.staffByFactoryId.get("escola") ?? [])
    .filter((resident) => resident.skills.includes("ensino")).length;
  const collegeStudents = alive.filter((resident) => resident.higherTrack === "faculdade").length;
  const growthSummary = growth
    ? growthSummaryFor({
      demands: growth.demands,
      projects: growth.projects,
      schoolRooms: schoolFactory ? schoolFactory.machines.length : 0,
      schoolStudents: studentCount,
      schoolTeachers,
      college: growth.college,
      collegeStudents,
      openSubjects: openCollegeSubjects(growth.college.teachers),
    })
    : undefined;
  const waitingDemands = (growth?.demands ?? []).filter((demand) => demand.status !== "atendida");
  const waitingHousing = waitingDemands.filter((demand) => demand.kind === "moradia");
  const alerts = alertSummaryFor(houses);
  const avgCondition = builtHouses.length
    ? Math.round(builtHouses.reduce((sum, house) => sum + house.condition, 0) / builtHouses.length)
    : 0;
  const rentTotal = houses.reduce(
    (sum, house) => sum + (house.ownerId ? 0 : monthlyRentFor(house.condition, house.floors ?? 1)), 0,
  );
  const rentArrears = houses.reduce((sum, house) => sum + house.rentArrears, 0);
  const ownedHouses = houses.filter((house) => house.ownerId).length;
  const financedHouses = houses.filter((house) => (house.installmentsLeft ?? 0) > 0 && house.ownerId).length;
  const projects = growthSummary?.projects ?? [];
  const projectList = projects.length
    ? `<ul class="project-list">${projects.map((project) => {
        const lot = houseLotById(project.lotId) ?? houseLotById(project.id);
        void lot;
        const label = project.kind === "casa"
          ? `Casa nova (${project.lotId})`
          : project.label;
        const inner = `<span class="result-body"><strong>${escapeHtml(label)}</strong>
          <span class="muted">${PROJECT_STAGE_LABELS[project.stage]} · ${project.progress}%${project.stalledReason ? ` · parada: ${escapeHtml(project.stalledReason)}` : ""}</span>
          <span class="progress" role="progressbar" aria-valuenow="${project.progress}" aria-valuemin="0" aria-valuemax="100"><span style="width:${project.progress}%"></span></span></span>`;
        return `<li><button type="button" class="result-row" data-goto-project="${escapeHtml(project.id)}">${inner}</button></li>`;
      }).join("")}</ul>`
    : `<p class="empty-note">Nenhuma obra em andamento.</p>`;
  const waitingList = waitingHousing.length
    ? `<ul class="result-list">${waitingHousing.map((demand) => `
        <li>${demand.familyHomeId
          ? `<button type="button" class="result-row" data-goto-house="${escapeHtml(demand.familyHomeId)}">
              <span class="result-type result-type-alert">Espera</span>
              <span class="result-body"><strong>${escapeHtml(demand.label)}</strong>
              <span class="muted">${escapeHtml(demand.detail)} · desde o dia ${demand.sinceDay} (há ${world.day - demand.sinceDay} dia(s))</span></span>
            </button>`
          : `<div class="result-row result-static"><span class="result-body"><strong>${escapeHtml(demand.label)}</strong>
              <span class="muted">${escapeHtml(demand.detail)} · desde o dia ${demand.sinceDay}</span></span></div>`}</li>`).join("")}</ul>`
    : "";
  const otherDemands = waitingDemands.filter((demand) => demand.kind !== "moradia");
  const housingCard = card(
    "Moradia",
    `${families} família(s)`,
    `${occupiedHouses.length}/${builtHouses.length} <span>casas ocupadas</span>`,
    waitingHousing.length
      ? `${waitingHousing.length} família(s) aguardando casa — a cidade precisa construir.`
      : freeHouses > 0
        ? `${freeHouses} casa(s) livre(s) para quem formar família.`
        : "Todas as casas ocupadas e ninguém aguardando.",
    `
    ${rows([
      ["Casas livres", String(freeHouses)],
      ["Aguardando casa", String(waitingHousing.length)],
      ["Condição média", `${avgCondition}/100 · ${builtHouses.filter((h) => h.condition <= RENOVATION_THRESHOLD).length} pedindo reforma`],
      ["Aluguéis", `${money(rentTotal)}/mês${rentArrears > 0 ? ` · atraso ${money(rentArrears)}` : " · sem atraso"}`],
      ["Casas próprias", `${ownedHouses}${financedHouses ? ` (${financedHouses} financiada(s))` : ""}`],
      ["Alertas de moradia", alerts.alerts ? `${alerts.alerts} casa(s)` : "nenhum"],
      ...(otherDemands.length
        ? [["Demandas da cidade", otherDemands.map((d) => `${d.label} (desde o dia ${d.sinceDay})`).join(" · ")] as [string, string]]
        : []),
    ])}
    ${waitingList}
    <h4 class="card-subtitle">Obras em andamento</h4>
    ${projectList}`,
  );

  // --- Cartão Trabalho e estudo ---
  const slotsByProfession = new Map<string, number>();
  let openSlots = 0;
  for (const factory of world.factories) {
    const staff = (index.staffByFactoryId.get(factory.id) ?? [])
      .filter((resident) => meetsProfessionRequirement(resident.profession, factory.requiredProfession))
      .length;
    const slots = Math.max(0, factory.machines.length - staff);
    if (slots > 0) {
      openSlots += slots;
      const label = PROFESSION_LABELS[factory.requiredProfession];
      slotsByProfession.set(label, (slotsByProfession.get(label) ?? 0) + slots);
    }
  }
  const employed = alive.filter((resident) => resident.jobFactoryId !== "");
  const avgPerformance = employed.length
    ? Math.round(employed.reduce((sum, resident) => sum + resident.performance, 0) / employed.length)
    : 0;
  const warned = employed.filter((resident) => resident.performanceWarnings > 0).length;
  const examCooldown = unemployed.filter((resident) => world.day < resident.examCooldownUntilDay).length;
  const formalBuilders = alive.filter((resident) => resident.profession === "pedreiro").length;
  const studyingNow = alive.filter(
    (resident) => resident.state === "studying" && resident.location === "school",
  ).length;
  const workCard = card(
    "Trabalho e estudo",
    `${unemployed.length} desempregado(s)`,
    `${openSlots} <span>vagas abertas</span>`,
    openSlots > 0 && unemployed.length > 0
      ? "Há vaga e há quem procure: a prova de candidatura decide quem entra."
      : openSlots > 0
        ? "Vagas esperando gente qualificada aparecer."
        : unemployed.length > 0
          ? "Sem vaga aberta para quem está desempregado."
          : "Todo mundo que pode trabalhar está trabalhando.",
    `
    ${rows([
      ["Vagas por profissão", slotsByProfession.size
        ? [...slotsByProfession.entries()].map(([label, count]) => `${label}: ${count}`).join(" · ")
        : "nenhuma"],
      ["Empregados", `${employed.length} · desempenho médio ${avgPerformance}/100${warned ? ` · ${warned} com advertência` : ""}`],
      ["Aguardando nova prova", String(examCooldown)],
      ["Pedreiros formais", String(formalBuilders)],
      ["Escola", growthSummary
        ? `${growthSummary.schoolStudents} aluno(s) · ${growthSummary.schoolRooms} sala(s) · ${growthSummary.schoolTeachers} professor(es)${growthSummary.schoolWaitingStudents > 0 ? ` · ${growthSummary.schoolWaitingStudents} esperando vaga` : ""} · ${studyingNow} em aula agora`
        : `${studentCount} aluno(s)`],
      ["Faculdade", growthSummary
        ? `${growthSummary.collegeBuilding ? "prédio pronto" : "sem prédio ainda"} · abertas: ${growthSummary.collegeOpen.length ? growthSummary.collegeOpen.map((s) => COLLEGE_SUBJECT_LABELS[s]).join(", ") : "nenhuma"} · ${growthSummary.collegeStudents} aluno(s) · ${growthSummary.collegeGraduates} formando(s)`
        : "—"],
      ...(growthSummary && growthSummary.collegeWaiting.length
        ? [["Matérias fechadas", growthSummary.collegeWaiting.map((s) => collegeWaitingLabel(s)).join(" · ")] as [string, string]]
        : []),
    ])}
    <div class="card-actions">
      <button type="button" class="chip" data-map-filter="desempregados">Desempregados no mapa (${unemployed.length})</button>
      <button type="button" class="chip" data-goto-factory="escola">Inspetor da escola</button>
    </div>`,
  );

  // --- Cartão História ---
  const milestones = [...(world.milestones ?? [])].reverse();
  const milestoneTarget = (kind: string, label: string): string => {
    const houseMatch = /casa (\d+)/i.exec(label);
    if (kind === "primeira-casa" && houseMatch) {
      return `data-goto-house="casa-${houseMatch[1]}"`;
    }
    if (kind === "primeira-turma" || kind === "primeiro-professor") {
      return `data-goto-factory="escola"`;
    }
    return `data-goto-place="praca" data-x="${cityLayout.plaza.x}" data-z="${cityLayout.plaza.z}" data-label="Praça Central"`;
  };
  const historyCard = card(
    "História",
    `ano ${date.year} · ${MONTH_NAMES[date.month - 1]}`,
    `${world.day} <span>dias de cidade</span>`,
    milestones.length
      ? `Último marco: ${escapeHtml(milestones[0].label)} (dia ${milestones[0].day}).`
      : "A história ainda está começando.",
    milestones.length
      ? `<ol class="timeline">${milestones.slice(0, 8).map((milestone) => {
          const milestoneDate = dateFromAbsoluteDay(milestone.day);
          return `<li><button type="button" class="result-row" ${milestoneTarget(milestone.kind, milestone.label)}>
            <span class="result-type">Dia ${milestone.day}</span>
            <span class="result-body"><strong>${escapeHtml(milestone.label)}</strong>
            <span class="muted">ano ${milestoneDate.year} · ${MONTH_NAMES[milestoneDate.month - 1]} · dia ${milestoneDate.dayOfMonth}</span></span>
          </button></li>`;
        }).join("")}</ol>`
      : `<p class="empty-note">Nenhum marco registrado ainda.</p>`,
  );

  // --- Cartão Eventos ---
  const events = classifyEvents(world, index, state.eventFilter, 8);
  const eventsCard = card(
    "Eventos recentes",
    `${world.events.length} registro(s)`,
    `${events.length} <span>no filtro</span>`,
    "Clique num evento para ir até o lugar do fato.",
    `${eventFilterChipsHtml(state.eventFilter)}${eventListHtml(events)}`,
  );

  return `<div class="dashboard-head">
      <h2>Como está a cidade?</h2>
      <button type="button" class="panel-close" data-close-panel aria-label="Fechar dashboard">✕ fechar</button>
      <span class="muted">ano ${date.year} · ${MONTH_NAMES[date.month - 1]} · dia ${date.dayOfMonth} · ${alive.length} pessoas · felicidade ${avgHappiness}</span>
    </div>
    <div class="dashboard-grid">
      ${peopleCard}${economyCard}${housingCard}${workCard}${historyCard}${eventsCard}
    </div>`;
}

/** Resumo de uma linha do topo-direito (§3.1): população, felicidade
 *  com tendência e o fato mais importante do momento. */
export function summaryLineText(
  world: WorldState,
  index: WorldIndex,
  series: ClientSeries,
): string {
  const alive = index.aliveResidents;
  const avgHappiness = alive.length
    ? Math.round(alive.reduce((sum, resident) => sum + resident.happiness, 0) / alive.length)
    : 0;
  const trend = series.happinessTrend();
  const arrow = trend && trend.delta !== 0 ? ` ${trendArrow(trend.delta)}` : "";
  const attention = attentionResidents(index);
  const firstShortage = world.economy?.shortages[0];
  const waiting = (world.growth?.demands ?? []).filter((d) => d.status !== "atendida").length;
  const headline = firstShortage
    ? `falta ${itemNames[firstShortage.item]} na ${firstShortage.factoryName} há ${world.day - firstShortage.sinceDay} dia(s)`
    : attention.length
      ? `${attention.length} precisando de atenção (${attention[0].name}: ${attentionReason(attention[0])})`
      : waiting > 0
        ? `${waiting} demanda(s) aguardando`
        : "cidade tranquila";
  return `${alive.length} pessoas · felicidade ${avgHappiness}${arrow} · ${headline}`;
}

export { houseLabel };
