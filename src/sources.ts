import { SITE_RULES } from "./rules";
import type { SiteRule } from "./rules";

export interface LibApi {
  appId: string;
  engineInstanceId: string;
  typeId: string;
}

export type SourceGroup = "notify" | "activity";

export interface Source {
  slug: string;
  name: string;
  url: string;
  group?: SourceGroup;
  /** trs = static list page, lib = library's JSON API */
  mode?: "trs" | "lib";
  lib?: LibApi;
  /** extra regex (source string) for article links */
  include?: string;
  /** regex (source string) for links to skip */
  exclude?: string;
  /** force date from URL even if the page shows one */
  dateMode?: "auto" | "url";
  /** per-site extraction rule (see src/rules.ts) */
  rule?: SiteRule;
}

/**
 * The cron fires every 5 minutes; each invocation handles one shard
 * (SOURCES.filter by index modulo SHARD_COUNT), so every source is refreshed
 * about once an hour. Keep SHARD_COUNT in sync with the var in wrangler.jsonc
 * and with the 5-minute cron expression.
 */
const NOTICE_SOURCES: Source[] = [
  { slug: "jjxy", name: "继续教育学院", url: "https://jjxy.hunau.edu.cn/xwgg/tzgg/" },
  { slug: "ied", name: "国际交流与合作处 / 国际教育学院", url: "https://ied.hunau.edu.cn/xwzx/ggtz/" },
  { slug: "tiyi", name: "体育学院", url: "https://tiyi.hunau.edu.cn/tzgg/" },
  { slug: "jyxy", name: "教育学院", url: "https://jyxy.hunau.edu.cn/xydt/tzgg/" },
  { slug: "buc", name: "商学院", url: "https://buc.hunau.edu.cn/xygk_7716/xykx/tzgg_7725/" },
  { slug: "gfxy", name: "公共管理与法学学院", url: "https://gfxy.hunau.edu.cn/tzgg_0/" },
  { slug: "eco", name: "经济学院", url: "https://eco.hunau.edu.cn/xyzx/tzgg/" },
  { slug: "mksxy", name: "马克思主义学院", url: "https://mksxy.hunau.edu.cn/tzgg/" },
  { slug: "zygcs", name: "湘江卓越工程学院", url: "https://zygcs.hunau.edu.cn/xyzx/tzgg/" },
  { slug: "design", name: "风景园林与艺术设计学院", url: "https://design.hunau.edu.cn/xbsy/tzgg/" },
  { slug: "sltm", name: "水利与土木工程学院", url: "https://sltm.hunau.edu.cn/xyzx/tzgg/" },
  { slug: "sci", name: "化学与材料科学学院", url: "https://sci.hunau.edu.cn/tzgg0/" },
  { slug: "xky", name: "信息与智能科学技术学院", url: "https://xky.hunau.edu.cn/tzgg_8472/" },
  { slug: "gxy", name: "机电工程学院", url: "https://gxy.hunau.edu.cn/xytz/" },
  { slug: "spkj", name: "食品科技学院", url: "https://spkj.hunau.edu.cn/xygk_8280/tzgg/" },
  { slug: "scxy", name: "水产学院", url: "https://scxy.hunau.edu.cn/xydt_9216/tztg_9218/" },
  { slug: "dwyxy", name: "动物医学院", url: "https://dwyxy.hunau.edu.cn/tzgg/" },
  { slug: "ansci", name: "动物科学技术学院", url: "https://ansci.hunau.edu.cn/tzgg/" },
  { slug: "hjst", name: "环境与生态学院", url: "https://hjst.hunau.edu.cn/xytz_9087/tzgg/" },
  { slug: "zyxy", name: "资源学院", url: "https://zyxy.hunau.edu.cn/xydt_9687/tzgg_9672/" },
  { slug: "sky", name: "生物科学技术学院", url: "https://sky.hunau.edu.cn/xggz/gsgg/" },
  { slug: "zbxy", name: "植物保护学院", url: "https://zbxy.hunau.edu.cn/tzgg/" },
  { slug: "yyyl", name: "园艺学院", url: "https://yyyl.hunau.edu.cn/tzgg/" },
  { slug: "nxy", name: "农学院", url: "https://nxy.hunau.edu.cn/gksx/tzgg/" },
  { slug: "inc", name: "信息中心", url: "https://inc.hunau.edu.cn/xwtz_0/tzgg/" },
  { slug: "gec", name: "通识教育中心", url: "https://gec.hunau.edu.cn/xwgg/tzgg/" },
  { slug: "houqin", name: "后勤保障中心", url: "https://houqin.hunau.edu.cn/gksx/tzgg/" },
  { slug: "xnqn", name: "团委", url: "https://xnqn.hunau.edu.cn/tzgg/" },
  { slug: "gh", name: "工会", url: "https://gh.hunau.edu.cn/tzgg/" },
  { slug: "ltxc", name: "离退休管理处", url: "https://ltxc.hunau.edu.cn/gzdt_0/tzgg/" },
  { slug: "xy", name: "学工站点", url: "https://xy.hunau.edu.cn/tzgg_8256/" },
  { slug: "sjc", name: "审计处", url: "https://sjc.hunau.edu.cn/dtxx/sjgg/" },
  { slug: "jcc", name: "计划财务处", url: "https://jcc.hunau.edu.cn/tzgg/" },
  { slug: "jc", name: "创新创业学院", url: "https://jc.hunau.edu.cn/tzgg/" },
  { slug: "xczx", name: "乡村振兴中心", url: "https://xczx.hunau.edu.cn/tzgg/" },
  { slug: "skc", name: "社会科学处", url: "https://skc.hunau.edu.cn/tzgs/" },
  { slug: "kjc", name: "科学技术处", url: "https://kjc.hunau.edu.cn/tzgg/" },
  { slug: "yjsy", name: "研究生院", url: "https://yjsy.hunau.edu.cn/tzgg/" },
  { slug: "dhr", name: "人事处", url: "https://dhr.hunau.edu.cn/tzgg/" },
  { slug: "bwc", name: "保卫处", url: "https://bwc.hunau.edu.cn/tzgg/" },
  { slug: "dag", name: "档案馆", url: "https://dag.hunau.edu.cn/tzgg/" },
  { slug: "jwc", name: "教务处", url: "https://jwc.hunau.edu.cn/tzgg/" },
  {
    slug: "lib",
    name: "图书馆",
    url: "https://lib.hunau.edu.cn/engine2/general/more?appId=60680&pageId=30146&wfwfid=33430&websiteId=24995&rootAppId=",
    mode: "lib",
    lib: { appId: "60680", engineInstanceId: "153820", typeId: "2137301" },
  },
  { slug: "www", name: "学校主页", url: "https://www.hunau.edu.cn/tzgg/" },
  { slug: "swol", name: "学生工作部（处）、人民武装部", url: "https://swol.hunau.edu.cn/sylm/tzgg/" },
  { slug: "tpd", name: "采购与招标中心", url: "https://tpd.hunau.edu.cn/tzgg/" },
  { slug: "zs", name: "招生网", url: "https://zs.hunau.edu.cn/zskx/" },
];

const ACTIVITY_SOURCES: Source[] = [
  { slug: "buc-hd", name: "商学院·活动", url: "https://buc.hunau.edu.cn/xygk_7716/xykx/smlt/", group: "activity" },
  { slug: "gfxy-hd", name: "公共管理与法学学院·学术动态", url: "https://gfxy.hunau.edu.cn/xsdt/", group: "activity" },
  { slug: "zygcs-hd", name: "湘江卓越工程学院·活动预告", url: "https://zygcs.hunau.edu.cn/xyzx/hdyg/", group: "activity" },
  { slug: "design-hd", name: "风景园林与艺术设计学院·学术预告", url: "https://design.hunau.edu.cn/xbsy/xsyg/", group: "activity" },
  { slug: "sltm-hd", name: "水利与土木工程学院·水木学术沙龙", url: "https://sltm.hunau.edu.cn/kxyj_0/smxssl/", group: "activity" },
  { slug: "xky-hd", name: "信息与智能科学技术学院·学术活动", url: "https://xky.hunau.edu.cn/kxyj/xshd/", group: "activity" },
  { slug: "gxy-hd", name: "机电工程学院·学术动态", url: "https://gxy.hunau.edu.cn/xkky/xsdt/", group: "activity" },
  { slug: "spkj-hd", name: "食品科技学院·活动预告", url: "https://spkj.hunau.edu.cn/hdyg/", group: "activity" },
  { slug: "scxy-xjlt", name: "水产学院·学术讲坛", url: "https://scxy.hunau.edu.cn/kxyjyshfw_9201/xsjl_9159/xjlt_9161/", group: "activity" },
  { slug: "scxy-mjjt", name: "水产学院·名家讲坛", url: "https://scxy.hunau.edu.cn/kxyjyshfw_9201/xsjl_9159/mjjt_9162/", group: "activity" },
  { slug: "ansci-hd", name: "动物科学技术学院·学术活动", url: "https://ansci.hunau.edu.cn/xshd/", group: "activity" },
  { slug: "hjst-hd", name: "环境与生态学院·学术活动", url: "https://hjst.hunau.edu.cn/kxyj_9097/xshd_9088/", group: "activity" },
  { slug: "zyxy-hd", name: "资源学院·学术活动", url: "https://zyxy.hunau.edu.cn/xydt_9687/xshd_9673/", group: "activity" },
  { slug: "sky-hd", name: "生物科学技术学院·学术活动", url: "https://sky.hunau.edu.cn/kxyj_0/xshd/", group: "activity" },
  { slug: "yyyl-hd", name: "园艺学院·学术活动", url: "https://yyyl.hunau.edu.cn/kxyj/xshd/", group: "activity" },
  { slug: "nxy-hd", name: "农学院·学术活动", url: "https://nxy.hunau.edu.cn/xysh/xshd/", group: "activity" },
  { slug: "xnqn-hd", name: "团委·活动预告", url: "https://xnqn.hunau.edu.cn/hdyg/", group: "activity" },
  {
    slug: "lib-hd",
    name: "图书馆·活动预告",
    url: "https://lib.hunau.edu.cn/engine2/general/more?appId=60685&pageId=30146&wfwfid=33430&websiteId=24995",
    group: "activity",
    mode: "lib",
    lib: { appId: "60685", engineInstanceId: "153831", typeId: "2137318" },
  },
  { slug: "www-hd", name: "学校主页·学术活动", url: "https://www.hunau.edu.cn/xshd/", group: "activity" },
];

for (const source of NOTICE_SOURCES) {
  const rule = SITE_RULES[source.slug];
  if (rule) source.rule = rule;
}

export const SOURCES: Source[] = [...NOTICE_SOURCES, ...ACTIVITY_SOURCES];
export const SOURCES_BY_GROUP: Record<SourceGroup, Source[]> = {
  notify: NOTICE_SOURCES,
  activity: ACTIVITY_SOURCES,
};
export const SOURCE_BY_SLUG = new Map(SOURCES.map((s) => [s.slug, s]));
