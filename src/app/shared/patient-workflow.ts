import { NovoPaciente } from '../models/novo-paciente';

export type PatientWorkflowKey =
  | 'draft'
  | 'stock-left'
  | 'delivered'
  | 'collection-in-progress'
  | 'collection-done'
  | 'in-hand-br'
  | 'sent-luminara'
  | 'result-ready';

export type PatientBadgeTone = 'neutral' | 'draft' | 'warning' | 'info' | 'success' | 'danger';

export interface PatientStatusMeta {
  key: PatientWorkflowKey;
  label: string;
  tone: PatientBadgeTone;
}

export interface PatientTimelineItem {
  key:
    | 'stock-left'
    | 'delivered'
    | 'collection-in-progress'
    | 'collection-done'
    | 'in-hand-br'
    | 'sent-luminara'
    | 'result-ready';
  title: string;
  state: 'completed' | 'current' | 'upcoming' | 'overdue';
  date?: string;
}

const workflowOrder: PatientWorkflowKey[] = [
  'stock-left',
  'delivered',
  'collection-in-progress',
  'collection-done',
  'in-hand-br',
  'sent-luminara',
  'result-ready'
];

function normalizeText(value?: string): string {
  return (value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

function isFinalTimelineStatus(status?: string): boolean {
  const normalized = normalizeText(status);
  return normalized.includes('resultado pronto') || normalized.includes('concluido') || normalized.includes('concluído');
}

function hasLaterStepProgress(patient: NovoPaciente): boolean {
  return !!(
    patient.dataEntrega ||
    patient.dataColetaProcesso ||
    patient.dataColetaRealizada ||
    patient.dataEmMaoBrasil ||
    patient.dataEnviadoLuminara
  );
}

function inferWorkflowFromStatus(patient: NovoPaciente): PatientWorkflowKey | undefined {
  const status = normalizeText(patient.statusResultado);
  if (!status) {
    return undefined;
  }
  if (status.includes('resultado pronto') || status.includes('concluido') || status.includes('concluído')) {
    return 'result-ready';
  }
  if (status.includes('enviado para centro de amostras luminara')) {
    return 'result-ready';
  }
  if (status.includes('em mao centro de amostras brasil')) {
    return 'sent-luminara';
  }
  if (status.includes('coleta realizada')) {
    return 'in-hand-br';
  }
  if (status.includes('coleta em processo')) {
    return 'collection-done';
  }
  return undefined;
}

export function isDraftPatient(patient: NovoPaciente): boolean {
  return normalizeText(patient.statusResultado).includes('rascunho');
}

export function getPatientPrimaryDate(patient: NovoPaciente): string | undefined {
  return patient.atualizadoEm ?? patient.criadoEm ?? patient.dataPrevisao;
}

export function getPatientSearchValue(patient: NovoPaciente): string {
  return [patient.nome, patient.codigoIdentificacao, patient.telefone, patient.codigoRastreio].filter(Boolean).join(' ');
}

export function getPatientWorkflowKey(patient: NovoPaciente): PatientWorkflowKey {
  if (isDraftPatient(patient)) {
    return 'draft';
  }

  const stockLeftCompleted = !!patient.dataSaidaEstoque || hasLaterStepProgress(patient);
  const statusWorkflow = inferWorkflowFromStatus(patient);

  let workflowFromDates: PatientWorkflowKey;
  if (!stockLeftCompleted) {
    workflowFromDates = 'stock-left';
  } else if (!patient.dataEntrega) {
    workflowFromDates = 'delivered';
  } else if (!patient.dataColetaProcesso) {
    workflowFromDates = 'collection-in-progress';
  } else if (!patient.dataColetaRealizada) {
    workflowFromDates = 'collection-done';
  } else if (!patient.dataEmMaoBrasil) {
    workflowFromDates = 'in-hand-br';
  } else if (!patient.dataEnviadoLuminara) {
    workflowFromDates = 'sent-luminara';
  } else {
    workflowFromDates = 'result-ready';
  }

  if (!statusWorkflow) {
    return workflowFromDates;
  }

  const dateRank = workflowOrder.indexOf(workflowFromDates);
  const statusRank = workflowOrder.indexOf(statusWorkflow);
  return statusRank > dateRank ? statusWorkflow : workflowFromDates;
}

export function getPatientStatusMeta(patient: NovoPaciente): PatientStatusMeta {
  const key = getPatientWorkflowKey(patient);
  const isOverdue = !!patient.atrasado && key !== 'draft' && key !== 'result-ready';
  switch (key) {
    case 'draft':
      return { key, label: 'Rascunho', tone: 'neutral' };
    case 'stock-left':
      return { key, label: 'Kit saiu do estoque', tone: isOverdue ? 'danger' : 'warning' };
    case 'delivered':
      return { key, label: 'Kit entregue ao paciente', tone: isOverdue ? 'danger' : 'warning' };
    case 'collection-in-progress':
      return { key, label: 'Coleta em processo', tone: isOverdue ? 'danger' : 'warning' };
    case 'collection-done':
      return { key, label: 'Coleta realizada', tone: isOverdue ? 'danger' : 'warning' };
    case 'in-hand-br':
      return { key, label: 'Em mão Centro de Amostras Brasil', tone: isOverdue ? 'danger' : 'warning' };
    case 'sent-luminara':
      return { key, label: 'Enviado para Centro de Amostras Luminara', tone: isOverdue ? 'danger' : 'warning' };
    case 'result-ready':
      return { key, label: 'Resultado pronto', tone: 'success' };
  }
}

export function buildPatientTimeline(patient: NovoPaciente): PatientTimelineItem[] {
  const deliveredDisplayDate = patient.dataEntrega ?? (patient.atrasado ? patient.dataPrevisao : undefined);
  const workflowKey = getPatientWorkflowKey(patient);
  const stockLeftDisplayDate = patient.dataSaidaEstoque ?? (workflowKey !== 'stock-left' ? patient.criadoEm ?? patient.atualizadoEm : undefined);
  const workflowRank = workflowOrder.indexOf(workflowKey);
  const currentIndex = workflowRank >= 0 ? workflowRank : 0;
  const timelineBase: Array<{ key: PatientTimelineItem['key']; title: string; date?: string }> = [
    {
      key: 'stock-left',
      title: 'Kit saiu do estoque',
      date: stockLeftDisplayDate
    },
    {
      key: 'delivered',
      title: 'Kit entregue ao paciente',
      date: deliveredDisplayDate
    },
    {
      key: 'collection-in-progress',
      title: 'Coleta em processo',
      date: patient.dataColetaProcesso
    },
    {
      key: 'collection-done',
      title: 'Coleta realizada',
      date: patient.dataColetaRealizada
    },
    {
      key: 'in-hand-br',
      title: 'Em mão Centro de Amostras Brasil',
      date: patient.dataEmMaoBrasil
    },
    {
      key: 'sent-luminara',
      title: 'Enviado para Centro de Amostras Luminara',
      date: patient.dataEnviadoLuminara
    },
    {
      key: 'result-ready',
      title: 'Resultado pronto',
      date: workflowKey === 'result-ready' ? patient.atualizadoEm ?? patient.dataEnviadoLuminara : undefined
    }
  ];

  const timeline: PatientTimelineItem[] = timelineBase.map((item, index) => ({
    key: item.key,
    title: item.title,
    state: isFinalTimelineStatus(patient.statusResultado)
      ? 'completed'
      : index < currentIndex
        ? 'completed'
        : index === currentIndex
          ? 'current'
          : 'upcoming',
    date: item.date
  }));

  if (patient.atrasado && currentIndex === 1 && !patient.dataEntrega) {
    timeline[1] = {
      ...timeline[1],
      state: 'overdue'
    };
  }

  return timeline;
}

export function countPatientsByWorkflow(patients: NovoPaciente[]): Record<PatientWorkflowKey, number> {
  return patients.reduce<Record<PatientWorkflowKey, number>>(
    (acc, patient) => {
      const key = getPatientWorkflowKey(patient);
      acc[key] += 1;
      return acc;
    },
    {
      draft: 0,
      'stock-left': 0,
      delivered: 0,
      'collection-in-progress': 0,
      'collection-done': 0,
      'in-hand-br': 0,
      'sent-luminara': 0,
      'result-ready': 0
    }
  );
}
