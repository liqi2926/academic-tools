export type QualityMode = "high" | "strict" | "broad";

export interface VenueTierResult {
  tierLabel: string; // e.g. "CCF-A 顶会" | "顶级期刊" | "CCF-B / 高水平" | "国内权威核心" | "核心期刊" | "预印本" | ""
  tierScore: number; // numeric boost for quality ranking
  isPeerReviewed: boolean;
  isLowSignalRepo: boolean;
}

const LOW_SIGNAL_PATTERNS = [
  /\bzenodo\b/i,
  /\bfigshare\b/i,
  /\bRESEARCHGATE\b/i,
  /\bOSF Preprints\b/i,
  /\bSSRN\b/i,
  /\bAuthorea\b/i,
  /\bPreprints\.org\b/i,
  /\bTechRxiv\b/i,
  /\bhal-\d/i,
];

const TOP_MULTIDISCIPLINARY_JOURNALS = [
  /^nature(\s+(medicine|biotechnology|methods|machine intelligence|communications|human behaviour|neuroscience|electronics|physics|energy|materials|reviews|computational science))?$/i,
  /^science(\s+(advances|robotics|immunology|translational medicine))?$/i,
  /^cell(\s+(reports|systems|metabolism))?$/i,
  /^the lancet/i,
  /^new england journal of medicine/i,
  /^jama\b/i,
  /^pnas\b|proceedings of the national academy of sciences/i,
];

const CCF_A_CONFERENCES = [
  /\b(acl|association for computational linguistics)\b/i,
  /\b(neurips|neural information processing systems)\b/i,
  /\b(icml|international conference on machine learning)\b/i,
  /\b(iclr|international conference on learning representations)\b/i,
  /\b(cvpr|computer vision and pattern recognition)\b/i,
  /\b(iccv|international conference on computer vision)\b/i,
  /\b(aaai)\b/i,
  /\b(ijcai)\b/i,
  /\b(sigir)\b/i,
  /\b(sigkdd|kdd|knowledge discovery and data mining)\b/i,
  /\b(the web conference|world wide web|www\s*20\d\d)\b/i,
  /\b(sigmod|vldb|icde)\b/i,
  /\b(sigcomm|nsdi|infocom|mobicom)\b/i,
  /\b(sosp|osdi|eurosys|usenix atc|fast|asplos|isca|micro|hpca)\b/i,
  /\b(usenix security|ieee symposium on security and privacy|ccs|computer and communications security|ndss)\b/i,
  /\b(siggraph|chi|human factors in computing systems|uist|cscw)\b/i,
  /\b(icse|fse|esec\/fse|ase|oopsla|pldi|popl)\b/i,
  /\b(stoc|focs|lics|cav)\b/i,
  /\b(acm multimedia|acm mm)\b/i,
];

const CCF_A_JOURNALS = [
  /\b(tpami|pattern analysis and machine intelligence)\b/i,
  /\b(tkde|knowledge and data engineering)\b/i,
  /\b(ieee transactions on image processing)\b/i,
  /\b(ieee transactions on information forensics and security|tifs)\b/i,
  /\b(ieee transactions on dependable and secure computing|tdsc)\b/i,
  /\b(ieee transactions on software engineering)\b/i,
  /\b(ieee transactions on mobile computing)\b/i,
  /\b(ieee transactions on computers)\b/i,
  /\b(ieee\/acm transactions on networking)\b/i,
  /\b(ieee journal on selected areas in communications|jsac)\b/i,
  /\b(acm computing surveys|csur)\b/i,
  /\b(journal of machine learning research|jmlr)\b/i,
  /\b(international journal of computer vision|ijcv)\b/i,
  /\b(artificial intelligence)\b/i,
  /^computational linguistics$|\b(transactions of the association for computational linguistics|tacl)\b/i,
  /\b(acm transactions on information systems|tois)\b/i,
  /\b(acm transactions on database systems|tods)\b/i,
  /\b(acm transactions on graphics|tog)\b/i,
  /\b(journal of the acm|jacm)\b/i,
];

const CCF_B_VENUES = [
  /\b(emnlp|empirical methods in natural language processing)\b/i,
  /\b(naacl|coling|eacl|conll|lrec)\b/i,
  /\b(eccv|european conference on computer vision|wacv|bmvc)\b/i,
  /\b(miccai|icra|iros|rss|corl)\b/i,
  /\b(cikm|wsdm|recsys|ecir|ecml|pkdd|icdm|sdm|icmr)\b/i,
  /\b(colt|aistats|uai|aamas)\b/i,
  /\b(icassp|interspeech)\b/i,
  /\b(ieee transactions on neural networks and learning systems|tnnls)\b/i,
  /\b(ieee\/acm transactions on audio, speech, and language processing|taslp)\b/i,
  /\b(ieee transactions on multimedia|tmm)\b/i,
  /\b(ieee transactions on circuits and systems for video technology|tcsvt)\b/i,
  /\b(ieee transactions on visualization and computer graphics|tvcg)\b/i,
  /\b(ieee transactions on)/i,
  /\b(acm transactions on)/i,
  /\b(information processing & management|knowledge-based systems|pattern recognition|neural networks|expert systems with applications|information fusion|future generation computer systems|neurocomputing)\b/i,
  /\b(journal of medical internet research|npj digital medicine|biomedical informatics|bioinformatics)\b/i,
];

const CHINESE_CORE_JOURNALS = [
  /计算机学报/,
  /软件学报/,
  /计算机研究与发展/,
  /自动化学报/,
  /电子学报/,
  /通信学报/,
  /中国科学[:：]?\s*信息科学/,
  /中文信息学报/,
  /情报学报/,
  /模式识别与人工智能/,
  /中国图象图形学报/,
  /控制与决策/,
  /控制理论与应用/,
  /系统工程理论与实践/,
  /管理科学学报/,
  /管理世界/,
  /中国电机工程学报/,
  /机械工程学报/,
  /航空学报/,
  /测绘学报/,
  /Chinese Journal of Computers/i,
  /Journal of Software/i,
  /Acta Automatica Sinica/i,
  /Science China Information Sciences/i,
];

export function evaluateVenueQuality(params: {
  venue?: string;
  url?: string;
  source?: string;
  sourceType?: string;
  workType?: string;
  isCore?: boolean;
}): VenueTierResult {
  const venue = (params.venue || "").trim();
  const url = (params.url || "").trim();
  const isArxiv =
    params.source === "arXiv" ||
    /\barxiv\b/i.test(venue) ||
    /arxiv\.org/i.test(url);

  if (isArxiv) {
    return {
      tierLabel: "预印本",
      tierScore: 6,
      isPeerReviewed: false,
      isLowSignalRepo: false,
    };
  }

  if (
    LOW_SIGNAL_PATTERNS.some((re) => re.test(venue) || re.test(url)) ||
    params.workType === "dataset" ||
    params.workType === "paratext" ||
    params.workType === "erratum" ||
    params.workType === "conference-abstract"
  ) {
    return {
      tierLabel: "",
      tierScore: -28,
      isPeerReviewed: false,
      isLowSignalRepo: true,
    };
  }

  if (TOP_MULTIDISCIPLINARY_JOURNALS.some((re) => re.test(venue))) {
    return { tierLabel: "顶级期刊", tierScore: 46, isPeerReviewed: true, isLowSignalRepo: false };
  }

  if (CCF_A_JOURNALS.some((re) => re.test(venue))) {
    return { tierLabel: "CCF-A / 顶刊", tierScore: 44, isPeerReviewed: true, isLowSignalRepo: false };
  }

  if (CCF_A_CONFERENCES.some((re) => re.test(venue)) || /aclanthology\.org|openaccess\.thecvf\.com|proceedings\.iclr\.cc|proceedings\.neurips\.cc|proceedings\.mlr\.press/i.test(url)) {
    // Distinguish EMNLP/NAACL/COLING in ACL Anthology
    if (/emnlp|naacl|coling|eacl/i.test(venue) || /emnlp|naacl|coling|eacl/i.test(url)) {
      return { tierLabel: "CCF-B / 高水平", tierScore: 36, isPeerReviewed: true, isLowSignalRepo: false };
    }
    return { tierLabel: "CCF-A 顶会", tierScore: 42, isPeerReviewed: true, isLowSignalRepo: false };
  }

  if (CHINESE_CORE_JOURNALS.some((re) => re.test(venue))) {
    return { tierLabel: "国内权威核心", tierScore: 38, isPeerReviewed: true, isLowSignalRepo: false };
  }

  if (CCF_B_VENUES.some((re) => re.test(venue))) {
    return { tierLabel: "CCF-B / 高水平", tierScore: 32, isPeerReviewed: true, isLowSignalRepo: false };
  }

  if (params.isCore) {
    return { tierLabel: "核心期刊", tierScore: 22, isPeerReviewed: true, isLowSignalRepo: false };
  }

  if (params.sourceType === "conference" || params.workType === "conference-paper") {
    return { tierLabel: "学术会议", tierScore: 14, isPeerReviewed: true, isLowSignalRepo: false };
  }

  if (params.sourceType === "journal" || params.workType === "article" || params.workType === "review") {
    if (venue && venue !== "Academic Publication" && !/repository|preprint/i.test(venue)) {
      return { tierLabel: "学术期刊", tierScore: 12, isPeerReviewed: true, isLowSignalRepo: false };
    }
  }

  if (params.sourceType === "repository" || params.workType === "preprint") {
    return { tierLabel: "预印本", tierScore: 2, isPeerReviewed: false, isLowSignalRepo: false };
  }

  return { tierLabel: "", tierScore: 0, isPeerReviewed: false, isLowSignalRepo: false };
}

export function computePaperQualityScore(params: {
  venueTier: VenueTierResult;
  citedByCount?: number;
  fwci?: number;
  hasAbstract: boolean;
  hasInstitutions: boolean;
  rankIndex: number; // 0-based relevance rank from search engine
  year: number;
}): number {
  let score = params.venueTier.tierScore;

  // Preserve relevance signal so off-topic high-cited papers don't dominate
  score += Math.max(0, 22 - params.rankIndex * 1.4);

  // Citation count (log-scaled, gentle cap)
  if (typeof params.citedByCount === "number" && params.citedByCount > 0) {
    score += Math.min(24, Math.log10(params.citedByCount + 1) * 9.5);
  }

  // FWCI (Field-Weighted Citation Impact — fair across recent years and disciplines!)
  if (typeof params.fwci === "number" && params.fwci > 0) {
    score += Math.min(20, Math.log2(params.fwci + 1) * 5.2);
  }

  // Metadata quality
  if (params.hasAbstract) score += 8;
  else score -= 12;
  if (params.hasInstitutions) score += 5;

  // Slight recency bonus for recent cutting-edge work (without overpowering top venues)
  const currentYear = new Date().getFullYear();
  if (params.year >= currentYear - 1) score += 4;
  else if (params.year >= currentYear - 2) score += 2;

  return Math.round(score * 10) / 10;
}
