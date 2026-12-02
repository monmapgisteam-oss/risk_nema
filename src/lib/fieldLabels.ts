import { ELEMENTS } from "./riskConfig";

/**
 * Mongolian names for the attribute fields of the object layers (edit form
 * and attribute table). An alias set on the layer in the portal wins; fields
 * not listed here keep their field name.
 */
const LABELS: Record<string, string> = {
  // Ids
  fid: "Дугаар (fid)",
  objectid: "Объектын дугаар",
  facilityid: "Байгууламжийн ID",
  id: "ID",
  site_id: "Цэгийн ID",
  globalid: "GlobalID",
  // Names
  name: "Нэр",
  name_mon: "Нэр (монгол)",
  name_eng: "Нэр (англи)",
  place_name: "Байршлын нэр",
  areaname: "Талбайн нэр",
  owner_name: "Эзэмшигч",
  // Administrative units
  aimag: "Аймаг",
  aimag_name: "Аймаг",
  aimagname: "Аймаг",
  aimag_na: "Аймаг",
  aimag_code: "Аймгийн код",
  aimag_co: "Аймгийн код",
  aimagid: "Аймгийн код",
  province_c: "Аймгийн код",
  province_i: "Аймгийн ID",
  province_n: "Аймаг (англи)",
  aimag_eng: "Аймаг (англи)",
  a_name_eng: "Аймаг (англи)",
  a_name_e: "Аймаг (англи)",
  soum_name: "Сум",
  soum_name_: "Сум",
  soumname: "Сум",
  soum_nam: "Сум",
  soum_code: "Сумын код",
  soum_code_: "Сумын код",
  soum_cod: "Сумын код",
  soumid: "Сумын код",
  soum_eng: "Сум (англи)",
  s_name_eng: "Сум (англи)",
  s_name_e: "Сум (англи)",
  soum_src: "Сумын код (эх сурвалж)",
  bagh_code: "Багийн код",
  bagh_cod: "Багийн код",
  baghid: "Багийн код",
  baghname: "Баг",
  baghname_m: "Баг (монгол)",
  baghname_e: "Баг (англи)",
  areabagh: "Багийн талбай",
  regionid: "Бүсийн код",
  regionname: "Бүс",
  regionna: "Бүс",
  r_name_mon: "Бүс (монгол)",
  r_name_m: "Бүс (монгол)",
  r_name_eng: "Бүс (англи)",
  r_name_e: "Бүс (англи)",
  // Location and size
  lat: "Өргөрөг",
  y: "Өргөрөг",
  long: "Уртраг",
  long_: "Уртраг",
  x: "Уртраг",
  area: "Талбай",
  area_m2: "Талбай, м²",
  length: "Урт",
  length_m: "Урт, м",
  length_km: "Урт, км",
  length_k: "Урт, км",
  shape_leng: "Урт",
  SHAPE__Area: "Талбай (геометр)",
  SHAPE__Length: "Урт (геометр)",
  // Type
  type: "Төрөл",
  type_mon: "Төрөл (монгол)",
  type_eng: "Төрөл (англи)",
  type_code: "Төрлийн код",
  main_type: "Үндсэн төрөл",
  new_type_e: "Шинэ төрөл (англи)",
  site_type: "Цэгийн төрөл",
  // Buildings and facilities
  school_typ: "Сургуулийн төрөл",
  build_no: "Барилгын дугаар",
  construc_d: "Баригдсан он",
  const_date: "Баригдсан он",
  const_da: "Баригдсан он",
  floor_no: "Давхрын тоо",
  build_capa: "Хүчин чадал",
  available_: "Ашиглалтад байгаа эсэх",
  building_t: "Барилгын төрөл",
  capacity: "Хүчин чадал",
  deje: "Дэд бүтцийн түвшин",
  station_na: "Станцын нэр",
  station_ty: "Станцын төрөл",
  name_of_st: "Станцын нэр",
  azza_name: "Аж ахуйн нэгжийн нэр",
  azza_nam: "Аж ахуйн нэгжийн нэр",
  bridgename: "Гүүрний нэр",
  bridgena: "Гүүрний нэр",
  cul_type: "Хоолойн төрөл",
  cover_type: "Бүрхэвчийн төрөл",
  cover_ty: "Бүрхэвчийн төрөл",
  // Roads and railways
  roadname: "Замын нэр",
  roadcode: "Замын код",
  rd_length: "Замын урт",
  rd_lengt: "Замын урт",
  rd_sec_id: "Замын хэсгийн ID",
  rd_sec_i: "Замын хэсгийн ID",
  rdsec_name: "Замын хэсгийн нэр",
  rdsec_na: "Замын хэсгийн нэр",
  rdsec_type: "Замын хэсгийн төрөл",
  rdsec_leng: "Замын хэсгийн урт",
  rdsec_le: "Замын хэсгийн урт",
  pavement_t: "Хучилтын төрөл",
  pavement: "Хучилтын төрөл",
  rwsection: "Төмөр замын хэсэг",
  rwsectio: "Төмөр замын хэсэг",
  gaugecateg: "Царигийн ангилал",
  // Mining
  lic_type: "Тусгай зөвшөөрлийн төрөл",
  lic_status: "Тусгай зөвшөөрлийн төлөв",
  grant_date: "Олгосон огноо",
  exp_date: "Дуусах огноо",
  fee_due_da: "Төлбөр төлөх хугацаа",
  cancelreas: "Цуцалсан шалтгаан",
  hol_reg: "Эзэмшигчийн регистр",
  mineralgro: "Ашигт малтмалын бүлэг",
  minerals_i: "Ашигт малтмал",
  mining_typ: "Уурхайн төрөл",
  deposit_ty: "Ордын төрөл",
  radioactiv: "Цацраг идэвхт",
  rare_earth: "Газрын ховор элемент",
  petro_type: "Газрын тосны төрөл",
  // Indices
  cvi: "Нэгдсэн эмзэг байдлын ангилал",
  cvi_mhei: "Олон аюулын эмзэг байдлын ангилал",
  pvi: "Физик эмзэг байдлын ангилал",
  mhei: "Олон аюулд өртөх индекс",
  mhei_el345: "Олон аюул · дунд-маш их өртөлтийн ангилал",
  mhei_expcl: "Олон аюулд өртөх ангилал",
  mhei_exp: "Олон аюулд өртөх ангилал",
  totexphazs: "Өртөх аюулын тоо",
  n: "Тоо",
  // Other
  on: "Он",
  on_: "Он",
  rplc_cost: "Орлуулах өртөг",
  note: "Тайлбар",
  number_of_: "Тоо",
  volume_of_: "Хэмжээ",
  sum: "Нийлбэр",
  created_user: "Үүсгэсэн хэрэглэгч",
  created_date: "Үүсгэсэн огноо",
  creation_d: "Үүсгэсэн огноо",
  last_edited_user: "Сүүлд засварласан",
  last_edited_date: "Сүүлд засварласан огноо",
};

const HAZARD_NAMES: Record<string, string> = {
  eq: "Газар хөдлөлт",
  ds: "Шороон шуурга",
  ws: "Салхин шуурга",
  ss: "Цасан шуурга",
  dr: "Ган",
  dz: "Зуд",
  fl: "Үер",
  wf: "Ой, хээрийн гал түймэр",
  zd: "Зооноз",
  lt: "Аянга",
  mh: "Олон аюул",
  all: "Нэгдсэн",
};

/** Per-hazard fields: <hz>_soum, <hz>_<element>_el, cvi_<hz> … */
function hazardLabel(name: string): string | null {
  const cvi = /^cvi_([a-z]+)$/.exec(name);
  if (cvi && HAZARD_NAMES[cvi[1]])
    return `${HAZARD_NAMES[cvi[1]]} · эмзэг байдлын ангилал`;
  const m = /^([a-z]+)_(.+)$/.exec(name);
  const hz = m && HAZARD_NAMES[m[1]];
  if (!m || !hz) return null;
  const rest = m[2];
  const el = /^([a-z]+)_el$/.exec(rest);
  if (el) return `${hz} · ${ELEMENTS[el[1]] ?? el[1]} · өртөлтийн ангилал`;
  const what: Record<string, string> = {
    soum: "сумын оноо",
    soumcl: "сумын ангилал",
    cvi: "эмзэг байдлын ангилал",
    evi: "ААН-ийн эмзэг байдлын ангилал",
    el345: "дунд-маш их өртөлтийн ангилал",
    vl45: "их, маш их эмзэг байдлын ангилал",
    expcl: "өртөх байдлын ангилал",
    expclas: "өртөх байдлын ангилал",
    code: "код",
  };
  return what[rest] ? `${hz} · ${what[rest]}` : null;
}

/** Mongolian label of a field; `alias` is the layer's own alias. */
export function fieldLabel(name: string, alias?: string): string {
  if (alias && alias !== name) return alias;
  const direct = LABELS[name] ?? hazardLabel(name);
  if (direct) return direct;
  // Join copies: soum_cod_1, baghname_2 … -> same name, numbered.
  const copy = /^(.+?)_(\d)$/.exec(name);
  if (copy) {
    const base = LABELS[copy[1]] ?? LABELS[`${copy[1]}_`] ?? hazardLabel(copy[1]);
    if (base) return `${base} (${Number(copy[2]) + 1})`;
  }
  return name;
}

/** Keys, join leftovers and ids: never edited by hand. */
const KEY_FIELD =
  /^(fid|fid_\w+|objectid|objectid_\d|id|id1|id_1|facilityid|globalid|site_id|orig_fid|target_fid|join_count|ruleid|core_id_\w+|rcode3(_1)?)$/i;
/** Administrative units: follow from where the object is. */
const PLACE_FIELD =
  /^(aimag|aimag_\w+|aimagid|aimagname|a_name_\w+|province_\w|soum_\w+|soumid(_1)?|soumname|s_name_\w+|bagh_\w+|baghid|baghname\w*|areabagh\w*|region\w*|r_name_\w+)$/i;
/** Measured from the geometry. */
const GEOMETRY_FIELD =
  /^(shape_\w+|area|area_m2|length|length_\w+|lat|long_?|x|y|x\d|adj_\w+)$/i;

/**
 * Fields left out of the edit form: keys, place names and codes, geometry
 * measures, and technical fields without a Mongolian name. The attribute
 * table still shows them.
 */
export function isFormHidden(name: string) {
  return (
    // The year of a row is set by the app (year switch, "Мөр нэмэх").
    name === "on" ||
    name === "on_" ||
    KEY_FIELD.test(name) ||
    PLACE_FIELD.test(name) ||
    GEOMETRY_FIELD.test(name) ||
    // Join copies (roadcode_1 -> "Замын код (2)") repeat another field.
    (/_\d$/.test(name) && / \(\d\)$/.test(fieldLabel(name))) ||
    fieldLabel(name) === name
  );
}
