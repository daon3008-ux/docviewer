/*
 * 대구병원정보 — 몸 부위·증상으로 진료과 찾기 (배포 웹앱 보조 스크립트)
 *  - 검색 번들(assets/index-*.js)이 이 파일의 window.__bodySearch 를 불러 씁니다.
 *  - 사전 내용은 원본 src/lib/bodyParts.ts 와 같습니다 (body_topics.json 에서 함께 생성).
 *  - 개인정보를 모으거나 다른 곳으로 보내지 않으며, 검색어는 이 기기 화면 안에서만 씁니다.
 */
(function () {
  "use strict";

  var TOPICS = [
    { id: "heart", label: "심장",
      keywords: ["심장", "가슴", "혈압", "고혈압", "저혈압", "혈관", "부정맥", "흉부", "심근경색", "협심증", "심혈관", "콜레스테롤", "순환기", "동맥경화", "판막"],
      categories: ["내과", "종합병원"],
      nameWords: ["심장", "순환", "흉부", "심혈관", "가슴"] },
    { id: "leg", label: "다리·무릎",
      keywords: ["다리", "무릎", "발목", "발가락", "발바닥", "발뒤꿈치", "종아리", "허벅지", "고관절", "인대", "힘줄", "족저근막", "반월상연골", "무릎관절", "발", "관절", "관절염"],
      categories: ["정형외과", "통증의학과", "재활의학과"],
      nameWords: ["무릎", "관절", "척추", "재활", "정형", "통증", "족"] },
    { id: "spine", label: "허리·척추",
      keywords: ["허리", "척추", "디스크", "허리디스크", "골반", "좌골", "요통", "척추관절"],
      categories: ["정형외과", "통증의학과", "재활의학과"],
      nameWords: ["척추", "관절", "재활", "정형", "통증", "허리"] },
    { id: "bone", label: "뼈·골절",
      keywords: ["뼈", "골절", "골다공증", "골밀도", "염좌", "삠", "타박상", "성장판"],
      categories: ["정형외과", "통증의학과", "재활의학과"],
      nameWords: ["정형", "관절", "척추", "재활", "골"] },
    { id: "shoulder", label: "어깨·목",
      keywords: ["어깨", "목", "팔", "팔꿈치", "팔목", "손", "손목", "손가락", "손저림", "오십견", "회전근개", "목디스크", "결림", "담", "근육통", "테니스엘보"],
      categories: ["정형외과", "통증의학과", "재활의학과"],
      nameWords: ["어깨", "관절", "척추", "재활", "정형", "통증", "목"] },
    { id: "eye", label: "눈",
      keywords: ["눈", "시력", "백내장", "녹내장", "라식", "라섹", "결막염", "안구건조", "안구건조증", "눈물", "망막", "시신경", "근시", "원시", "난시", "노안", "다래끼", "안경", "눈병", "충혈", "사시", "약시", "비문증", "황반변성"],
      categories: ["안과"],
      nameWords: ["안과", "눈", "밝은", "아이"] },
    { id: "ent", label: "귀·코·목",
      keywords: ["귀", "코", "목", "목감기", "코감기", "비염", "이명", "귀울림", "어지럼", "어지럼증", "편도", "중이염", "축농증", "코막힘", "콧물", "재채기", "후각", "청력", "난청", "코피", "인후", "목소리", "쉰목소리", "비중격", "알레르기", "코골이", "귓속", "이통", "메니에르"],
      categories: ["이비인후과"],
      nameWords: ["이비인후", "귀", "코", "목"] },
    { id: "dental", label: "치아",
      keywords: ["치아", "이빨", "잇몸", "사랑니", "임플란트", "교정", "충치", "틀니", "신경치료", "구내염", "치주", "스케일링", "미백", "앞니", "어금니", "구강", "덴탈"],
      categories: ["치과"],
      nameWords: ["치과", "치아", "미소", "스마일", "교정", "플란트"] },
    { id: "digest", label: "위·장",
      keywords: ["위", "위장", "위염", "위궤양", "위암", "위산", "역류", "소화", "소화기", "복통", "대장", "장", "장염", "장내시경", "간", "간염", "간암", "간경화", "간질환", "간수치", "지방간", "당뇨", "갑상선", "내시경", "설사", "변비", "항문", "치질", "췌장", "담석", "황달", "복부", "배탈", "구토", "메스꺼움", "혈변"],
      categories: ["내과", "외과"],
      nameWords: ["내과", "소화", "대장", "항문", "외과", "위내과", "장내과"] },
    { id: "skin", label: "피부",
      keywords: ["피부", "두드러기", "여드름", "탈모", "아토피", "화상", "습진", "피부염", "건선", "무좀", "사마귀", "레이저", "주름", "기미", "쥐젖", "피지", "모공", "흉터"],
      categories: ["피부과"],
      nameWords: ["피부"] },
    { id: "neuro", label: "머리·신경",
      keywords: ["두통", "뇌", "뇌졸중", "뇌경색", "뇌출혈", "뇌전증", "뇌종양", "마비", "치매", "손떨림", "신경", "신경통", "기억력", "건망증", "머리", "편두통", "경련", "파킨슨", "알츠하이머", "중풍"],
      categories: ["신경과", "종합병원"],
      nameWords: ["신경", "뇌", "두통"] },
    { id: "mind", label: "마음·수면",
      keywords: ["우울", "우울증", "불면", "불면증", "불안", "불안장애", "공황", "정신", "정신건강", "조울증", "adhd", "주의력", "스트레스", "중독", "화병", "상담"],
      categories: ["정신과"],
      nameWords: ["정신", "마음"] },
    { id: "urinary", label: "소변·신장",
      keywords: ["소변", "전립선", "방광", "신장", "요로", "요로감염", "신우신염", "요실금", "혈뇨", "신장결석", "요로결석", "방광염", "요도염", "포경", "성기능", "발기", "조루"],
      categories: ["비뇨의학과"],
      nameWords: ["비뇨", "신장", "방광", "전립선", "요로"] },
    { id: "woman", label: "여성·임신",
      keywords: ["임신", "출산", "여성", "생리", "생리통", "산전", "산후", "부인과", "자궁", "난소", "갱년기", "폐경", "불임", "피임", "질염", "임산부", "태아", "유산"],
      categories: ["산부인과"],
      nameWords: ["산부인", "여성", "부인"] },
    { id: "child", label: "아이",
      keywords: ["아이", "아기", "유아", "어린이", "소아", "신생아", "영유아", "예방접종", "백신", "소아청소년", "청소년", "성장클리닉", "키성장", "달빛어린이"],
      categories: ["소아과"],
      nameWords: ["소아", "어린이", "아이", "키즈"] },
    { id: "hanui", label: "한방",
      keywords: ["한방", "침", "한약", "추나", "한의", "경락", "약침", "부항", "뜸", "사상체질", "보약", "첩약"],
      categories: ["한의원"],
      nameWords: ["한의", "한방"] },
    { id: "checkup", label: "건강검진",
      keywords: ["건강검진", "검진", "건강진단", "종합검진"],
      categories: ["가정의학과", "내과", "종합병원"],
      nameWords: ["검진", "가정의학"] }
  ];

  var CHIPS = [
    { label: "심장", query: "심장" },
    { label: "다리·무릎", query: "다리·무릎" },
    { label: "허리·척추", query: "허리·척추" },
    { label: "어깨·목", query: "어깨·목" },
    { label: "눈", query: "눈" },
    { label: "귀·코·목", query: "귀·코·목" },
    { label: "치아", query: "치아" },
    { label: "위·장", query: "위·장" },
    { label: "피부", query: "피부" },
    { label: "머리·신경", query: "머리·신경" }
  ];

  function norm(s) { return String(s == null ? "" : s).toLowerCase(); }

  function tokenize(query) {
    return norm(query).trim().split(/[\s·・,，、/]+/).filter(Boolean);
  }

  function topicMatchesWord(topic, word) {
    for (var i = 0; i < topic.keywords.length; i++) {
      var k = topic.keywords[i];
      if (k.length === 1 ? word === k : word.indexOf(k) !== -1) return true;
    }
    return false;
  }

  function topicsForWord(word) {
    var out = [];
    for (var i = 0; i < TOPICS.length; i++) if (topicMatchesWord(TOPICS[i], word)) out.push(TOPICS[i]);
    return out;
  }

  function contains(list, v) { return list.indexOf(v) !== -1; }

  function activeBodySearch(query) {
    var tokens = tokenize(query);
    if (!tokens.length) return null;
    var words = [], topics = [], perWord = [];
    for (var i = 0; i < tokens.length; i++) {
      var w = tokens[i], hits = topicsForWord(w);
      if (!hits.length) continue;
      words.push(w);
      var cats = [];
      for (var j = 0; j < hits.length; j++) {
        var t = hits[j];
        if (!contains(topics, t)) topics.push(t);
        for (var c = 0; c < t.categories.length; c++) if (!contains(cats, t.categories[c])) cats.push(t.categories[c]);
      }
      perWord.push(cats);
    }
    if (!words.length) return null;
    var chosen = [];
    for (var a = 0; a < perWord[0].length; a++) {
      var cand = perWord[0][a], ok = true;
      for (var b = 1; b < perWord.length; b++) if (!contains(perWord[b], cand)) { ok = false; break; }
      if (ok) chosen.push(cand);
    }
    if (!chosen.length) {
      for (var p = 0; p < perWord.length; p++) for (var q = 0; q < perWord[p].length; q++) if (!contains(chosen, perWord[p][q])) chosen.push(perWord[p][q]);
    }
    var categories = [], nameWords = [];
    for (var x = 0; x < topics.length; x++) {
      var tp = topics[x];
      for (var y = 0; y < tp.categories.length; y++) if (contains(chosen, tp.categories[y]) && !contains(categories, tp.categories[y])) categories.push(tp.categories[y]);
      for (var z = 0; z < tp.nameWords.length; z++) if (!contains(nameWords, tp.nameWords[z])) nameWords.push(tp.nameWords[z]);
    }
    return { words: words, topics: topics, categories: categories, nameWords: nameWords };
  }

  /** 검색 번들의 필터에서 부르는 함수: 이름·진료과·주소 글자 또는 몸 부위 → 진료과로 맞는지 */
  function matchWord(h, text, word) {
    if (!word) return true;
    if (text.indexOf(word) !== -1) return true;
    var ts = topicsForWord(word);
    for (var i = 0; i < ts.length; i++) if (contains(ts[i].categories, h.category)) return true;
    return false;
  }

  /** 결과 상단 안내: { main, sub } 또는 null */
  function hint(query) {
    var active = activeBodySearch(query);
    if (!active) return null;
    var main = "“" + active.words.join(" · ") + "” 관련 진료과: " + active.categories.join(" · ");
    var sub = active.nameWords.length
      ? "이름에 ‘" + active.nameWords.slice(0, 4).join("·") + "’ 등이 든 병원을 먼저 보여 드립니다"
      : null;
    return { main: main, sub: sub };
  }

  /** 정렬 점수(작을수록 위): 이름에 전문 키워드·검색어가 든 병원 0, 나머지 1. 몸 부위 단어가 없으면 null */
  function ranker(query) {
    var active = activeBodySearch(query);
    if (!active) return null;
    var boost = active.nameWords.slice();
    for (var i = 0; i < active.words.length; i++) if (active.words[i].length >= 2) boost.push(active.words[i]);
    return function (h) {
      var name = norm(h.name);
      for (var j = 0; j < boost.length; j++) if (boost[j] && name.indexOf(boost[j]) !== -1) return 0;
      return 1;
    };
  }

  function isChipOn(query, chipQuery) {
    var now = tokenize(query).join(" ");
    return now.length > 0 && now === tokenize(chipQuery).join(" ");
  }

  window.__bodySearch = {
    version: "body-search-1",
    topics: function () { return TOPICS; },
    chips: function () { return CHIPS; },
    tokenize: tokenize,
    matchWord: matchWord,
    hint: hint,
    ranker: ranker,
    isChipOn: isChipOn
  };
})();
