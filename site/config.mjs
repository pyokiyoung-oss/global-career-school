// 사이트 기본 설정. 사이트 주소는 Vercel 환경변수 SITE_URL로 바꿀 수 있습니다.
export const SITE = {
  name: '잡플레어 뉴스',
  nameEn: 'JobFlare News',
  publisher: '잡플레어',
  url: (process.env.SITE_URL || 'https://shedu.shop').replace(/\/$/, ''),
  tagline: '직업훈련·고용노동 정책·청년·중장년 취업 정책의 흐름을 매일 정리합니다.',
  description: '직업훈련·고용노동 정책·청년·중장년 취업 정책 동향을 공공기관 원문을 근거로 매일 정리하는 취업 전문 뉴스',
  // 베타 안내 띠. 정식 오픈 때 빈 문자열로 바꾸면 사라집니다.
  betaNotice: '베타 운영 중 · 매일 공공기관 보도자료를 자동 수집해 편집부 검수 후 게재합니다. [예시] 표시 기사는 화면 구성을 보여 주는 견본입니다.',
};

export const SECTIONS = [
  { id: 'policy', name: '고용노동 정책', desk: '정책부', intro: '고용노동부 정책 발표와 제도 변경, 고용 지원금 소식을 원문과 함께 정리합니다.' },
  { id: 'training', name: '직업훈련', desk: '훈련부', intro: '국민내일배움카드 신규 과정, 훈련 제도 변화, 훈련 수요와 만족도 동향을 다룹니다.' },
  { id: 'youth', name: '청년', desk: '청년부', intro: '청년 일자리 사업 공고와 청년 정책 변화를 마감일과 신청 방법 중심으로 전합니다.' },
  { id: 'midlife', name: '중장년', desk: '중장년부', intro: '재취업 지원, 신중년 일자리, 전직 지원 제도를 40대 이상 독자의 눈높이로 정리합니다.' },
  { id: 'support', name: '취업지원사업', desk: '경제부', intro: '정부·지자체 취업 지원사업 모집 공고와 마감 안내를 매일 업데이트합니다.' },
  { id: 'labor', name: '노동시장 리포트', desk: '노동시장팀', intro: '월간 고용동향과 실업률부터 구인·구직, 사업체 채용과 빈일자리, 기업 인력수요, 공공기관 채용 계획까지 노동시장의 흐름을 숫자와 그래프로 읽습니다.' },
  { id: 'analysis', name: '분석·가이드', desk: '편집진', intro: '한 주의 정책 흐름을 해설하고, 지원금 신청법 같은 실용 가이드를 씁니다.' },
  { id: 'news', name: '잡플레어 소식', desk: '편집진', intro: '발행사 잡플레어의 공지와 행사·제휴 소식입니다. 보도 기사와 구분해 "발행사 소식"으로 표기합니다.' },
];

// 메인 화면의 섹션 블록 순서
export const HOME_BLOCKS = ['youth', 'policy', 'training', 'analysis', 'support', 'labor', 'midlife'];

// 사이트 하단·소개 페이지의 발행 정보. 등록증이 나오면 regNo, regDate를 채웁니다(비면 [등록 후 기재] 표시).
export const PUB = {
  title: '잡플레어뉴스',                 // 제호
  company: '㈜비즈라인코리아',            // 발행소
  address: '서울특별시 구로구 구로중앙로 207, 2층 230호',
  publisher: '김직수',                   // 발행인
  editor: '김직수',                      // 편집인
  regNo: '',                             // 등록번호 (예: '서울 아00000')
  regDate: '',                           // 등록일
};

// 청소년보호정책(/youth-policy/)과 사이트 하단의 청소년보호책임자 표시.
// 빈 칸은 화면에 "[미정]" 표시로 강조됩니다. 정해지면 여기만 채우면 됩니다.
export const YOUTH = {
  company: '주식회사 비즈라인코리아',
  name: '',        // 청소년보호책임자 성명
  title: '',       // 직책
  phone: '',       // 전화번호
  email: '',       // 이메일
  effective: '',   // 시행일 (예: '2027년 1월 12일')
};
