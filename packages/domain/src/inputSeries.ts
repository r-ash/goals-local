/**
 * Input series catalogue: the index orders of the leapfrog Goals parameters that Scenarios edit.
 *
 * Orders VERIFIED (issue 02) against:
 *  - vendor/leapfrog-core/include/models/goals_simulation.hpp
 *      `enum Index` (lines ~66-98): S_MALE = 0, S_FEMALE = 1; RG_NONE = 0, RG_LRH = 1, RG_MRH = 2,
 *      RG_HRH = 3, RG_IDU = 4, RG_MSM = 5, RG_MSMLR = 6, RG_MSMMR = 7, RG_MSMHR = 8, RG_MSMIDU = 9.
 *      PrEP products (lines ~172-181): PREP_OralDaily = 0 ... PREP_PEP = 9.
 *      The PrEP effect loop skips female risk groups >= RG_MSM (lines ~763-766).
 *  - vendor/leapfrog-core/include/generated/config.hpp lines ~1664-1676: shapes
 *      prep_cov [nNS=2, nRG1=9, years], prep_method_mix [nNS=2, nPREPRG=10, nPREP+1=10, years].
 *  - SpectrumCommon/Util/LeapfrogDataMapping.py (leapfrog parameter mapping, avenir-spectrum-common
 *    0.1.26): `prep_cov = RN_PrEPCoverageTag[Male:Female+1, HV_None:HV_MSMIDU, :years] / 100`
 *    (HV_None=1..HV_MSMHR=9, so 9 groups: none, LRH, MRH, HRH, IDU, MSM, MSM-LR, MSM-MR, MSM-HR);
 *    `prep_method_mix = RN_MethodMixTag[Male:Female+1, HV_None:HV_MSMIDU+1, RN_PrEPOralDaily:
 *    RN_MaxInterventions, :years] / 100` (10 groups, 10 products in RN_PrEP* order 22..31);
 *    `art15plus_num` = HAART number per sex, or percent / 100 where `art15plus_isperc == 1`.
 *  - vendor/leapfrog-core goals_simulation.hpp ~3321: `art_coverage_rg` is only read when
 *    `art_entry_option == ART_ENTRY_PERCENT_BY_RISK_GROUP` (2); we only edit with option 0.
 *
 * All arrays are column-major: the first index varies fastest.
 * Note (from reading goals_simulation.hpp): `prep_effect` is accumulated only for risk groups
 * RG_LRH..RG_MSM, so prep inputs for MSM-LR/MR/HR and MSM-IDU currently have no effect in the model.
 */

export type Sex = 'male' | 'female';
export const SEXES: readonly Sex[] = ['male', 'female']; // leapfrog index 0, 1

export interface RiskGroupDef {
  id: string;
  label: string;
  /** Whether this Risk group exists for each sex (female MSM groups do not). */
  sexes: readonly Sex[];
}

/** Risk groups in leapfrog index order. The first 9 are in `prep_cov`; all 10 in `prep_method_mix`. */
export const PREP_RISK_GROUPS: readonly RiskGroupDef[] = [
  { id: 'none', label: 'Not sexually active', sexes: ['male', 'female'] },
  { id: 'lrh', label: 'Low-risk heterosexual', sexes: ['male', 'female'] },
  { id: 'mrh', label: 'Medium-risk heterosexual', sexes: ['male', 'female'] },
  { id: 'hrh', label: 'High-risk heterosexual', sexes: ['male', 'female'] },
  { id: 'idu', label: 'People who inject drugs', sexes: ['male', 'female'] },
  { id: 'msm', label: 'MSM', sexes: ['male'] },
  { id: 'msmlr', label: 'MSM low risk', sexes: ['male'] },
  { id: 'msmmr', label: 'MSM medium risk', sexes: ['male'] },
  { id: 'msmhr', label: 'MSM high risk', sexes: ['male'] },
  { id: 'msmidu', label: 'MSM who inject drugs', sexes: ['male'] },
];
export const PREP_COV_RISK_GROUP_COUNT = 9;

/** PrEP Products in leapfrog index order (`prep_method_mix` third dimension). */
export const PREP_PRODUCTS: readonly { id: string; label: string }[] = [
  { id: 'oral_daily', label: 'Oral daily' },
  { id: 'oral_monthly', label: 'Oral monthly' },
  { id: 'oral_con', label: 'Oral + condom' },
  { id: 'inject_1mo', label: 'Injectable 1-month' },
  { id: 'inject_2mo', label: 'Injectable 2-month (CAB-LA)' },
  { id: 'inject_6mo', label: 'Injectable 6-month (lenacapavir)' },
  { id: 'ring', label: 'Ring' },
  { id: 'bnabs', label: 'bNAbs' },
  { id: 'implant', label: 'Implant' },
  { id: 'pep', label: 'PEP' },
];

export type Intervention = 'prep_cov' | 'prep_mix' | 'art_cov';

export interface SeriesRef {
  intervention: Intervention;
  sex: Sex;
  /** Risk group id; absent for ART coverage. */
  riskGroup?: string;
}

/** Stable Input series key, e.g. `prep_cov|female|hrh`, `prep_mix|female|hrh`, `art_cov|male`. */
export function seriesKey(ref: SeriesRef): string {
  return ref.intervention === 'art_cov'
    ? `art_cov|${ref.sex}`
    : `${ref.intervention}|${ref.sex}|${ref.riskGroup}`;
}

export function parseSeriesKey(key: string): SeriesRef {
  const [intervention, sex, riskGroup] = key.split('|');
  if (
    (intervention !== 'prep_cov' && intervention !== 'prep_mix' && intervention !== 'art_cov') ||
    (sex !== 'male' && sex !== 'female') ||
    (intervention !== 'art_cov' && !riskGroup)
  ) {
    throw new Error(`Invalid Input series key: ${key}`);
  }
  return intervention === 'art_cov'
    ? { intervention, sex }
    : { intervention, sex, riskGroup: riskGroup as string };
}

export function sexIndex(sex: Sex): number {
  return SEXES.indexOf(sex);
}

export function riskGroupIndex(id: string): number {
  const i = PREP_RISK_GROUPS.findIndex((g) => g.id === id);
  if (i < 0) throw new Error(`Unknown Risk group: ${id}`);
  return i;
}

/** Column-major flat offset into `prep_cov` [2, 9, nYears]. */
export function prepCovOffset(sex: number, rg: number, year: number): number {
  return sex + 2 * rg + 2 * PREP_COV_RISK_GROUP_COUNT * year;
}

/** Column-major flat offset into `prep_method_mix` [2, 10, 10, nYears]. */
export function prepMixOffset(sex: number, rg: number, product: number, year: number): number {
  return sex + 2 * rg + 2 * 10 * product + 2 * 10 * 10 * year;
}

/** Column-major flat offset into `art15plus_num` / `art15plus_isperc` [2, nYears]. */
export function artOffset(sex: number, year: number): number {
  return sex + 2 * year;
}

/** The Input series a user can edit (female MSM groups hidden), in display order. */
export function listInputSeries(): SeriesRef[] {
  const out: SeriesRef[] = [];
  for (const intervention of ['prep_cov', 'prep_mix'] as const) {
    for (const sex of SEXES) {
      for (const g of PREP_RISK_GROUPS) {
        if (!g.sexes.includes(sex)) continue;
        if (intervention === 'prep_cov' && riskGroupIndex(g.id) >= PREP_COV_RISK_GROUP_COUNT) {
          continue;
        }
        out.push({ intervention, sex, riskGroup: g.id });
      }
    }
  }
  for (const sex of SEXES) out.push({ intervention: 'art_cov', sex });
  return out;
}

const INTERVENTION_LABEL: Record<Intervention, string> = {
  prep_cov: 'PrEP coverage',
  prep_mix: 'PrEP product mix',
  art_cov: 'ART coverage',
};

/** Human label of an Input series, e.g. "PrEP coverage · Female · High-risk heterosexual". */
export function seriesLabel(key: string): string {
  let ref: SeriesRef;
  try {
    ref = parseSeriesKey(key);
  } catch {
    return key;
  }
  const sex = ref.sex === 'female' ? 'Female' : 'Male';
  const parts = [INTERVENTION_LABEL[ref.intervention], sex];
  if (ref.riskGroup) {
    parts.push(PREP_RISK_GROUPS.find((g) => g.id === ref.riskGroup)?.label ?? ref.riskGroup);
  }
  return parts.join(' · ');
}
