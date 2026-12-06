export type NavSection =
  | 'dashboard'
  | 'projects'
  | 'clients'
  | 'quotations'
  | 'invoices'
  | 'expenses'
  | 'payments'
  | 'progress'
  | 'documents'
  | 'reports'
  | 'subscription'
  | 'settings'
  | 'admin';

export type DashboardQuickAction = 'create_project' | 'log_expense' | 'create_invoice';

export interface UserProfile {
  id: number;
  email: string;
  fullName: string;
  phone: string;
  emailVerified: boolean;
  isSuperAdmin: boolean;
  roleSlug: string;
  roleName: string;
  permissions: string[];
}

export interface Company {
  id: number;
  name: string;
  tin: string;
  address: string;
  city: string;
  province: string;
  region: string;
  postal_code: string;
  phone: string;
  email: string;
  website: string;
  logo_data_url: string;
  vat_registered: number;
  vat_rate: number;
  withholding_tax_rate: number;
  default_currency: string;
  timezone: string;
  date_format: string;
  document_language: 'en' | 'fil';
  quotation_prefix: string;
  invoice_prefix: string;
  default_terms: string;
  status: string;
  is_demo: number;
}

export interface SubscriptionPlan {
  id: number;
  slug: string;
  name: string;
  price_php: number;
  max_active_projects: number | null;
  max_users: number | null;
  features: string[];
  is_active: number;
}

export interface SubscriptionStatus {
  id: number;
  company_id: number;
  plan_id: number;
  plan_slug: string;
  plan_name: string;
  price_php: number;
  max_active_projects: number | null;
  max_users: number | null;
  status: string;
  effectiveStatus: string;
  trial_ends_at: string | null;
  current_period_start: string;
  current_period_end: string;
  daysRemaining: number;
  features: string[];
}

export interface Client {
  id: number;
  company_id: number;
  name: string;
  company_name: string;
  contact_person: string;
  email: string;
  phone: string;
  address: string;
  tin: string;
  notes: string;
  project_count?: number;
  outstanding_balance?: number;
}

export interface ProjectMilestone {
  id: number;
  project_id: number;
  title: string;
  description: string;
  start_date: string;
  due_date: string;
  weight_pct: number;
  status: 'Pending' | 'In Progress' | 'Completed' | 'Delayed';
  depends_on_milestone_id: number | null;
  completed_at: string | null;
}

export interface Project {
  id: number;
  company_id: number;
  client_id: number;
  client_name?: string;
  project_ref: string;
  title: string;
  location: string;
  description: string;
  contract_amount: number;
  start_date: string;
  target_completion_date: string;
  actual_completion_date: string | null;
  project_manager_name: string;
  status: 'Planning' | 'Ongoing' | 'On Hold' | 'Completed' | 'Cancelled';
  completion_pct: number;
  depends_on_project_id?: number | null;
  milestones?: ProjectMilestone[];
  total_expenses?: number;
  total_collected?: number;
  total_billed?: number;
}

export interface QuotationItem {
  id?: number;
  item_type: 'Material' | 'Labor' | 'Equipment' | 'Subcontract';
  description: string;
  unit: string;
  quantity: number;
  unit_price: number;
  line_total: number;
}

export interface Quotation {
  id: number;
  client_id: number;
  client_name?: string;
  project_id: number | null;
  project_title?: string;
  project_ref?: string;
  quotation_no: string;
  issue_date: string;
  valid_until: string;
  title: string;
  description: string;
  language: 'en' | 'fil';
  subtotal: number;
  discount_type: 'fixed' | 'percent';
  discount_value: number;
  discount_amount: number;
  tax_rate: number;
  tax_amount: number;
  total_amount: number;
  terms: string;
  prepared_by: string;
  approved_by: string;
  status: string;
  items: QuotationItem[];
}

export interface InvoiceItem {
  id?: number;
  description: string;
  unit: string;
  quantity: number;
  unit_price: number;
  line_total: number;
}

export interface Invoice {
  id: number;
  client_id: number;
  client_name?: string;
  project_id: number | null;
  project_title?: string;
  project_ref?: string;
  quotation_id: number | null;
  invoice_no: string;
  billing_type: string;
  progress_pct: number;
  issue_date: string;
  due_date: string;
  payment_terms: string;
  subtotal: number;
  additional_charges: number;
  discount_amount: number;
  tax_rate: number;
  tax_amount: number;
  retention_rate: number;
  retention_amount: number;
  total_amount: number;
  amount_paid: number;
  status: 'Unpaid' | 'Partially Paid' | 'Fully Paid' | 'Overdue';
  notes: string;
  items: InvoiceItem[];
}

export interface Expense {
  id: number;
  project_id: number;
  project_title?: string;
  project_ref?: string;
  category_name: string;
  expense_ref: string;
  description: string;
  vendor_name: string;
  amount: number;
  expense_date: string;
  receipt_doc_id: number | null;
  receipt_filename: string;
  recorded_by: string;
}

export interface Payment {
  id: number;
  invoice_id: number;
  invoice_no?: string;
  invoice_total?: number;
  invoice_paid?: number;
  invoice_status?: string;
  client_id: number;
  client_name?: string;
  project_id: number | null;
  project_title?: string;
  project_ref?: string;
  payment_no: string;
  payment_date: string;
  amount: number;
  payment_method: string;
  reference_no: string;
  received_by: string;
  notes: string;
}

export interface DashboardActivity {
  id: number;
  action: string;
  entityType: string;
  entityId: string;
  category: 'projects' | 'billing' | 'expenses' | 'team';
  title: string;
  entityLabel: string;
  details: string;
  actorName: string;
  actorEmail: string;
  section: NavSection;
  createdAt: string;
}

