export type UserRole = 'ADMIN' | 'TELECALLER';

export type LeadStatus =
  | 'NEW'
  | 'FOLLOW_UP'
  | 'INTERESTED'
  | 'SITE_VISIT'
  | 'CLOSED'
  | 'NOT_INTERESTED';

export interface User {
  id: number;
  name: string;
  email: string;
  role: UserRole;
  phone?: string | null;
}

export interface ExtraCsvField {
  key: string;
  label: string;
  value: string;
}

export interface CallLog {
  id: number;
  leadId: number;
  agentId: number | null;
  agentName: string;
  statusAfter: LeadStatus;
  callType?: string;
  phoneNumber?: string | null;
  deviceCallId?: string | null;
  recordingPath?: string | null;
  recordingMime?: string | null;
  duration: string;
  note: string;
  calledAt: string;
}

export interface Lead {
  id: number;
  leadCode: string;
  name: string;
  phone: string;
  email: string | null;
  propertyInterest: string;
  budget: string;
  location: string;
  source: string;
  extraData: ExtraCsvField[] | null;
  status: LeadStatus;
  assignedToId: number | null;
  assignedTo: {
    id: number;
    name: string;
    email: string;
  } | null;
  nextFollowUp: string | null;
  createdAt: string;
  updatedAt: string;
  callLogs: CallLog[];
}

export interface LeadsKpis {
  dueToday: number;
  newLeads?: number;
  callsToday?: number;
  totalAssigned?: number;
  totalLeads?: number;
}
