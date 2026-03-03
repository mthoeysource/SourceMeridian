import { getValidCredentials, type PurpleLabCredentials } from "./auth.js";

export interface Provider {
  npi: string;
  first_name: string;
  last_name: string;
  credential: string;
  specialty: string;
  organization_name: string | null;
  entity_type: "individual" | "organization";
  status: string;
  addresses: ProviderAddress[];
}

export interface ProviderAddress {
  address_type: string;
  line1: string;
  line2: string | null;
  city: string;
  state: string;
  zip: string;
  phone: string | null;
  fax: string | null;
}

export interface ProviderDetail extends Provider {
  taxonomy_codes: TaxonomyCode[];
  affiliations: Affiliation[];
  insurances_accepted: string[];
  prescribing_summary: PrescribingSummary | null;
  quality_metrics: QualityMetrics | null;
}

export interface TaxonomyCode {
  code: string;
  description: string;
  primary: boolean;
}

export interface Affiliation {
  organization_npi: string;
  organization_name: string;
  affiliation_type: string;
  start_date: string | null;
  end_date: string | null;
}

export interface ReferralPattern {
  referring_npi: string;
  referring_name: string;
  referred_to_npi: string;
  referred_to_name: string;
  referral_count: number;
  period: string;
}

export interface PrescribingSummary {
  total_claims: number;
  total_prescriptions: number;
  top_drugs: Array<{ drug_name: string; claim_count: number }>;
  period: string;
}

export interface QualityMetrics {
  overall_score: number | null;
  measures: Array<{
    measure_id: string;
    measure_name: string;
    score: number | null;
  }>;
}

export interface ClaimsSummary {
  npi: string;
  provider_name: string;
  total_claims: number;
  total_beneficiaries: number;
  total_services: number;
  top_procedures: Array<{
    hcpcs_code: string;
    description: string;
    service_count: number;
  }>;
  payer_mix: Array<{ payer_type: string; claim_count: number }>;
  period: string;
}

export interface SearchParams {
  name?: string;
  npi?: string;
  specialty?: string;
  city?: string;
  state?: string;
  zip?: string;
  organization?: string;
  limit?: number;
  offset?: number;
}

export interface PaginatedResponse<T> {
  data: T[];
  total: number;
  limit: number;
  offset: number;
  has_more: boolean;
}

async function authenticatedFetch(
  path: string,
  params?: Record<string, string | number | undefined>
): Promise<unknown> {
  const credentials = await getValidCredentials();
  return apiRequest(credentials, path, params);
}

async function apiRequest(
  credentials: PurpleLabCredentials,
  path: string,
  params?: Record<string, string | number | undefined>
): Promise<unknown> {
  const url = new URL(`${credentials.baseUrl}${path}`);

  if (params) {
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== null) {
        url.searchParams.set(key, String(value));
      }
    }
  }

  const response = await fetch(url.toString(), {
    method: "GET",
    headers: {
      Authorization: `Bearer ${credentials.accessToken}`,
      Accept: "application/json",
    },
  });

  if (!response.ok) {
    const errorBody = await response.text().catch(() => "");
    throw new Error(
      `PurpleLab API error (HTTP ${response.status}): ${errorBody || response.statusText}`
    );
  }

  return response.json();
}

export async function searchProviders(
  params: SearchParams
): Promise<PaginatedResponse<Provider>> {
  const queryParams: Record<string, string | number | undefined> = {
    name: params.name,
    npi: params.npi,
    specialty: params.specialty,
    city: params.city,
    state: params.state,
    zip: params.zip,
    organization: params.organization,
    limit: params.limit ?? 20,
    offset: params.offset ?? 0,
  };

  return authenticatedFetch(
    "/api/v1/providers/search",
    queryParams
  ) as Promise<PaginatedResponse<Provider>>;
}

export async function getProvider(npi: string): Promise<ProviderDetail> {
  return authenticatedFetch(
    `/api/v1/providers/${encodeURIComponent(npi)}`
  ) as Promise<ProviderDetail>;
}

export async function getProviderAffiliations(
  npi: string
): Promise<Affiliation[]> {
  return authenticatedFetch(
    `/api/v1/providers/${encodeURIComponent(npi)}/affiliations`
  ) as Promise<Affiliation[]>;
}

export async function getProviderReferrals(
  npi: string,
  direction: "incoming" | "outgoing" = "outgoing",
  limit: number = 20
): Promise<ReferralPattern[]> {
  return authenticatedFetch(
    `/api/v1/providers/${encodeURIComponent(npi)}/referrals`,
    { direction, limit }
  ) as Promise<ReferralPattern[]>;
}

export async function getProviderClaims(
  npi: string,
  period?: string
): Promise<ClaimsSummary> {
  return authenticatedFetch(
    `/api/v1/providers/${encodeURIComponent(npi)}/claims`,
    { period }
  ) as Promise<ClaimsSummary>;
}

export async function getProviderPrescribing(
  npi: string,
  period?: string
): Promise<PrescribingSummary> {
  return authenticatedFetch(
    `/api/v1/providers/${encodeURIComponent(npi)}/prescribing`,
    { period }
  ) as Promise<PrescribingSummary>;
}

export async function getProviderQuality(
  npi: string
): Promise<QualityMetrics> {
  return authenticatedFetch(
    `/api/v1/providers/${encodeURIComponent(npi)}/quality`
  ) as Promise<QualityMetrics>;
}
