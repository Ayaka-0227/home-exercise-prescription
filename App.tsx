import { StatusBar } from 'expo-status-bar';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { Image, KeyboardAvoidingView, Modal, Platform, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { authRedirectUrl, supabase } from './lib/supabase';

type RegistrationFields = {
  birthDay: string;
  birthMonth: string;
  birthYear: string;
  email: string;
  emailConfirmation: string;
  firstName: string;
  firstNameKana: string;
  lastName: string;
  lastNameKana: string;
  password: string;
  passwordConfirmation: string;
};

type DateField = 'birthYear' | 'birthMonth' | 'birthDay';

type QuestionnaireAnswers = Record<string, string>;

type SafetyClass = 'A' | 'B' | 'C';

type ExerciseLoadLevel = 1 | 2 | 3 | 4 | 5;

const questionnaireAnswersStorageKey = 'myreha.questionnaireAnswers';

type QuestionnaireFieldConfig = {
  id: string;
  keyboardType?: 'default' | 'number-pad' | 'decimal-pad';
  label: string;
  optional?: boolean;
  options?: readonly string[];
  placeholder?: string;
  unit?: string;
};

type QuestionnaireItem =
  | { detailFields?: Readonly<Record<string, QuestionnaireFieldConfig>>; id: string; kind: 'single'; options: readonly string[]; title: string }
  | { fields: readonly QuestionnaireFieldConfig[]; id: string; kind: 'fields'; title: string }
  | { id: string; kind: 'individualDiagnosis'; title: string }
  | { flexibilityParts?: readonly string[]; id: string; kind: 'multiSelect'; options: readonly string[]; postureParts?: readonly string[]; title: string }
  | { id: string; intensityLevels: readonly string[]; kind: 'painDetail'; parts: readonly string[]; timings: readonly string[]; title: string }
  | { id: string; kind: 'checklist'; photos?: readonly { id: string; label: string }[]; questions: readonly string[]; title: string };

const colors = {
  main: '#78B7C5',
  mainText: '#2B3A42',
  sub: '#E6F2F5',
  subText: '#8CA1AF',
} as const;

const individualDiagnosisPageId = 'individualDiagnosis';
const sitUpQuestionKey = 'physicalCheck.4';
const sitUpLevelKey = 'physicalCheck.sitUpLevel';
const neckConditions = [
  '頚椎症',
  '頚椎椎間板ヘルニア',
  '頚部脊柱管狭窄症',
  '頚椎症性神経根症',
  '頚椎症性脊髄症',
  '頚椎後縦靱帯骨化症',
  'OPLL',
  '脊髄圧迫',
  '頚椎すべり症',
  '頚椎不安定症',
  '頚椎圧迫骨折',
  '頚髄損傷',
  '頚椎損傷',
] as const;
const backConditions = [
  '腰椎椎間板ヘルニア',
  '腰部脊柱管狭窄症',
  '腰椎分離症',
  '腰椎分離すべり症',
  '腰痛',
  '胸椎圧迫骨折',
  '腰椎圧迫骨折',
  '腰椎側弯症',
  '圧迫骨折',
  '脊柱管狭窄症',
] as const;

const questionnaireItems: readonly QuestionnaireItem[] = [
  {
    id: 'basic', title: '基本情報', kind: 'fields', fields: [
      { id: 'age', label: '年齢', unit: '歳', keyboardType: 'number-pad' },
      { id: 'height', label: '身長', unit: 'cm', keyboardType: 'decimal-pad' },
      { id: 'weight', label: '体重', unit: 'kg', keyboardType: 'decimal-pad' },
      { id: 'occupation', label: '職種', placeholder: '例: 事務職' },
      { id: 'hobby', label: '趣味', optional: true, placeholder: '例: ウォーキング、旅行' },
      { id: 'workPosture', label: '仕事中の姿勢', options: ['座り仕事が多い', '立ち仕事が多い', '身体を動かす仕事', 'その他'] },
      { id: 'sittingHours', label: '1日に座っている時間', unit: '時間', keyboardType: 'decimal-pad' },
      { id: 'dailySteps', label: '1日の歩数', optional: true, unit: '歩', keyboardType: 'number-pad' },
    ],
  },
  { id: 'medicalHistory', title: '既往歴・医療情報', kind: 'multiSelect', options: ['高血圧', '糖尿病', '心疾患', '骨折歴', '特になし'] },
  {
    id: 'body', title: '身体の悩み', kind: 'multiSelect', options: ['肩こり', '姿勢', '体力低下', '体重増加', '柔軟性の低下', '特になし'],
    postureParts: ['ストレートネック', '猫背', '反り腰'],
    flexibilityParts: ['肩関節', '股関節', '足関節'],
  },
  {
    id: 'pain', title: '痛みについて', kind: 'painDetail',
    parts: ['首・肩', '腰', '股関節', '膝', 'その他'],
    intensityLevels: ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10'],
    timings: ['安静時', '動作時', '朝方', '夕方以降', '常に'],
  },
  { id: 'daily', title: '日常生活', kind: 'single', options: ['座っている時間が長い', '階段や歩行が不安', '家事や仕事で疲れやすい', '特に困っていない'] },
  {
    id: 'exercise', title: '運動習慣', kind: 'single', options: ['ほとんどしていない', '週に1〜2回', '週に3回以上', '毎日している'],
    detailFields: {
      'ほとんどしていない': { id: 'currentExercise', label: 'どんな運動をしていますか？', optional: true, placeholder: '例：散歩、体操' },
      '週に1〜2回': { id: 'currentExercise', label: 'どんな運動をしていますか？', optional: true, placeholder: '例：散歩、体操' },
      '週に3回以上': { id: 'currentExercise', label: 'どんな運動をしていますか？', optional: true, placeholder: '例：散歩、体操' },
      '毎日している': { id: 'currentExercise', label: 'どんな運動をしていますか？', optional: true, placeholder: '例：散歩、体操' },
    },
  },
  { id: 'environment', title: '運動環境', kind: 'single', options: ['自宅で運動したい', '屋外で運動できる', '施設を利用できる'] },
  {
    id: 'safety', title: '安全確認', kind: 'checklist', questions: [
      '医師から心臓に問題があると言われたことがありますか？',
      '運動をすると息切れしたり、胸部に痛みを感じたりしますか？',
      '身体を動かしていない時に胸部の痛みを感じたり、不整脈を感じたりすることがありますか？',
      '運動すると足腰の痛みが悪化しますか？',
      '医師から運動を制限されていますか？',
    ],
  },
  {
    id: 'physicalCheck', title: '身体機能チェック', kind: 'checklist', questions: [
      '10分以上歩くことができる',
      '手すりなしで階段の昇り降りができる',
      '片足立ちで10秒以上バランスを保てる',
      'しゃがんだ姿勢から自力で立ち上がれる',
      '仰向けで両膝を曲げた状態から、上体を起こすことができる',
    ],
    photos: [
      { id: 'front', label: '正面を撮影してください' },
      { id: 'right', label: '右側面を撮影してください' },
      { id: 'left', label: '左側面を撮影してください' },
    ],
  },
  {
    id: 'goal', title: '目標', kind: 'single', options: ['体力をつけたい', '減量', '増量', '趣味活動再開', 'その他'],
    detailFields: {
      '体力をつけたい': { id: 'runningDistance', keyboardType: 'decimal-pad', label: '何km走られるようにしたいか（任意）', optional: true, unit: 'km' },
      '減量': { id: 'weightLoss', keyboardType: 'decimal-pad', label: '何kg減量したいか', unit: 'kg' },
      '増量': { id: 'weightGain', keyboardType: 'decimal-pad', label: '何kg増量したいか', unit: 'kg' },
      '趣味活動再開': { id: 'hobby', label: 'どんな趣味か' },
    },
  },
] as const;

const individualDiagnosisItem: QuestionnaireItem = {
  id: individualDiagnosisPageId,
  title: '個別診断',
  kind: 'individualDiagnosis',
};

const birthYears = Array.from({ length: 101 }, (_, index) => String(new Date().getFullYear() - index));
const birthMonths = Array.from({ length: 12 }, (_, index) => String(index + 1));
const birthDays = Array.from({ length: 31 }, (_, index) => String(index + 1));

export default function App() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [screen, setScreen] = useState<'login' | 'signUp' | 'questionnaire' | 'exercisePlan'>('login');
  const [registration, setRegistration] = useState<RegistrationFields>({
    birthDay: '', birthMonth: '', birthYear: '', email: '', emailConfirmation: '', firstName: '', firstNameKana: '', lastName: '', lastNameKana: '', password: '', passwordConfirmation: '',
  });
  const [gender, setGender] = useState('');
  const [questionnaireAnswers, setQuestionnaireAnswers] = useState<QuestionnaireAnswers>({});
  const [isQuestionnaireLoaded, setIsQuestionnaireLoaded] = useState(false);
  const [selectedQuestionnaireItemId, setSelectedQuestionnaireItemId] = useState<string | null>(null);
  const [selectedPosturePhotoId, setSelectedPosturePhotoId] = useState('front');
  const [isPosturePhotoCaptureOpen, setIsPosturePhotoCaptureOpen] = useState(false);
  const [isLoginPasswordVisible, setIsLoginPasswordVisible] = useState(false);
  const [isPasswordVisible, setIsPasswordVisible] = useState(false);
  const [isPasswordConfirmationVisible, setIsPasswordConfirmationVisible] = useState(false);
  const [activeDateField, setActiveDateField] = useState<DateField | null>(null);
  const selectedQuestionnaireItem = selectedQuestionnaireItemId === individualDiagnosisPageId
    ? individualDiagnosisItem
    : questionnaireItems.find((item) => item.id === selectedQuestionnaireItemId);
  const hasFractureHistory = (questionnaireAnswers['medicalHistory.options']?.split('|') ?? []).includes('骨折歴');
  const fracturePart = hasFractureHistory ? questionnaireAnswers['medicalHistory.fracture.part'] : undefined;
  const hasFractureSurgery = hasFractureHistory
    && questionnaireAnswers['medicalHistory.fracture.surgery'] === 'はい';
  const fractureSurgeryPart = hasFractureSurgery ? fracturePart : undefined;
  const medicalHistoryText = (questionnaireAnswers['medicalHistory.other'] ?? '')
    .normalize('NFKC').replace(/\s/g, '').replace(/頸/g, '頚').replace(/靭/g, '靱').toUpperCase();
  const hasNeckCondition = neckConditions.some((condition) => medicalHistoryText.includes(condition));
  const hasBackCondition = backConditions.some((condition) => medicalHistoryText.includes(condition));
  const hideSitUpQuestion = fracturePart === '腰' || fractureSurgeryPart === '首' || hasNeckCondition || hasBackCondition;

  useEffect(() => {
    AsyncStorage.getItem(questionnaireAnswersStorageKey).then((storedAnswers) => {
      if (storedAnswers) {
        const parsedAnswers = JSON.parse(storedAnswers) as QuestionnaireAnswers;
        const medicalHistory = parsedAnswers['medicalHistory.options']?.split('|') ?? [];
        if (medicalHistory.includes('手術歴')) {
          parsedAnswers['medicalHistory.options'] = medicalHistory.filter((option) => option !== '手術歴').join('|');
          parsedAnswers['medicalHistory.previousSurgerySelected'] = 'true';
          parsedAnswers['medicalHistory.fractureReviewRequired'] = 'true';
        }
        const footPainAnswer = parsedAnswers['safety.6'];
        const exerciseLimitAnswer = parsedAnswers['safety.7'];
        delete parsedAnswers['safety.3'];
        delete parsedAnswers['safety.4'];
        delete parsedAnswers['safety.5'];
        delete parsedAnswers['safety.6'];
        delete parsedAnswers['safety.7'];
        delete parsedAnswers['safety.8'];
        if (footPainAnswer !== undefined) {
          parsedAnswers['safety.3'] = footPainAnswer;
        }
        if (exerciseLimitAnswer !== undefined) {
          parsedAnswers['safety.4'] = exerciseLimitAnswer;
        }
        setQuestionnaireAnswers(parsedAnswers);
      }
      setIsQuestionnaireLoaded(true);
    }).catch(() => setIsQuestionnaireLoaded(true));
  }, []);

  useEffect(() => {
    if (isQuestionnaireLoaded) {
      AsyncStorage.setItem(questionnaireAnswersStorageKey, JSON.stringify(questionnaireAnswers)).catch(() => undefined);
    }
  }, [isQuestionnaireLoaded, questionnaireAnswers]);

  const datePickerOptions: Record<DateField, readonly string[]> = {
    birthYear: birthYears,
    birthMonth: birthMonths,
    birthDay: birthDays,
  };
  const datePickerLabels: Record<DateField, string> = {
    birthYear: '年',
    birthMonth: '月',
    birthDay: '日',
  };

  const handleLogin = async () => {
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setMessage('メールアドレスとパスワードを入力してください。');
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setMessage('メールアドレスの形式で入力してください。');
      return;
    }

    if (!supabase) {
      setMessage('ログインサービスの設定が完了していません。');
      return;
    }

    setMessage('');
    const { error } = await supabase.auth.signInWithPassword({ email: trimmedEmail, password });

    if (error) {
      console.error('signInWithPassword error:', error.message, error.status);

      if (error.message.toLowerCase().includes('email not confirmed')) {
        setMessage('確認メールのリンクを開いてメールアドレスを認証してから、もう一度ログインしてください。');
        return;
      }
      setMessage('メールアドレスまたはパスワードが正しくありません。');
      return;
    }

    setScreen('questionnaire');
  };

  const setQuestionnaireAnswer = (key: string, value: string) => {
    setQuestionnaireAnswers((current) => {
      if (key === sitUpQuestionKey) {
        const next = { ...current };
        if (current[key] === value) {
          delete next[key];
        } else {
          next[key] = value;
        }
        delete next[sitUpLevelKey];
        return next;
      }
      if (current[key] === value) {
        const next = { ...current };
        delete next[key];
        return next;
      }
      return { ...current, [key]: value };
    });
  };

  const setTrunkMobilityAnswer = (value: string) => {
    setQuestionnaireAnswers((current) => {
      const next = { ...current };
      if (current['individualDiagnosis.trunk'] === value) {
        delete next['individualDiagnosis.trunk'];
      } else {
        next['individualDiagnosis.trunk'] = value;
      }
      delete next['individualDiagnosis.trunk.difficultyDirection'];
      delete next['individualDiagnosis.trunk.painDirection'];
      return next;
    });
  };

  const setNeckMobilityAnswer = (value: string) => {
    setQuestionnaireAnswers((current) => {
      const next = { ...current };
      if (current['individualDiagnosis.neck'] === value) {
        delete next['individualDiagnosis.neck'];
      } else {
        next['individualDiagnosis.neck'] = value;
      }
      delete next['individualDiagnosis.neck.directions'];
      return next;
    });
  };

  const setLungeAnswer = (value: string) => {
    setQuestionnaireAnswers((current) => {
      const next = { ...current };
      if (current['individualDiagnosis.lunge'] === value) {
        delete next['individualDiagnosis.lunge'];
      } else {
        next['individualDiagnosis.lunge'] = value;
      }
      delete next['individualDiagnosis.lunge.side'];
      delete next['individualDiagnosis.lunge.右脚'];
      delete next['individualDiagnosis.lunge.左脚'];
      return next;
    });
  };

  const setArmRaiseAnswer = (value: string) => {
    setQuestionnaireAnswers((current) => {
      const next = { ...current };
      if (current['individualDiagnosis.armRaise'] === value) {
        delete next['individualDiagnosis.armRaise'];
      } else {
        next['individualDiagnosis.armRaise'] = value;
      }
      delete next['individualDiagnosis.armRaise.pain'];
      delete next['individualDiagnosis.armRaise.side'];
      return next;
    });
  };

  const isSafetyCheckBlocked = () => {
    const safetyItem = questionnaireItems.find((item) => item.id === 'safety');
    return Boolean(safetyItem?.kind === 'checklist'
      && safetyItem.questions.some((_, index) => questionnaireAnswers[`safety.${index}`] === 'はい'));
  };

  const returnToQuestionnaire = () => {
    setQuestionnaireAnswers((current) => {
      const next = { ...current };
      Object.keys(next).forEach((key) => {
        if (key.startsWith('safety.')) {
          delete next[key];
        }
      });
      return next;
    });
    setSelectedQuestionnaireItemId(null);
  };

  const getPainPresence = (itemId: string) => {
    const presence = questionnaireAnswers[`${itemId}.presence`];
    if (presence === 'はい' || presence === 'あり') return 'はい';
    if (presence === 'いいえ' || presence === 'なし') return 'いいえ';
    const detailKeys = ['part', 'intensity', 'timing', 'onset.value', 'onset.unit', 'aggravatingMovement'];
    return detailKeys.some((key) => Boolean(questionnaireAnswers[`${itemId}.${key}`])) ? 'はい' : '';
  };

  const setPainPresence = (itemId: string, presence: string) => {
    setQuestionnaireAnswers((current) => {
      const next = { ...current, [`${itemId}.presence`]: presence };
      if (presence === 'いいえ') {
        ['part', 'side', 'intensity', 'timing', 'onset.value', 'onset.unit', 'aggravatingMovement'].forEach((key) => {
          delete next[`${itemId}.${key}`];
        });
      }
      return next;
    });
  };

  const getIndividualDiagnosisContext = () => {
    const bodyOptions = questionnaireAnswers['body.options']?.split('|') ?? [];
    const postureParts = bodyOptions.includes('姿勢') ? questionnaireAnswers['body.postureParts']?.split('|') ?? [] : [];
    const flexibilityParts = bodyOptions.includes('柔軟性の低下') ? questionnaireAnswers['body.flexibilityParts']?.split('|') ?? [] : [];
    const painParts = getPainPresence('pain') === 'はい'
      ? questionnaireAnswers['pain.part']?.split('|') ?? []
      : [];
    const hasShoulderConcern = bodyOptions.includes('肩こり');
    const hasStraightNeck = postureParts.includes('ストレートネック');
    const hasRoundBack = postureParts.includes('猫背');
    const hasSwayBack = postureParts.includes('反り腰');
    const hasShoulderFlexibility = flexibilityParts.includes('肩関節');
    const hasHipFlexibility = flexibilityParts.includes('股関節');
    const hasAnkleFlexibility = flexibilityParts.includes('足関節');
    const hasHipSurgery = fractureSurgeryPart === '股関節';
    const hasShoulderOrNeckPain = painParts.includes('首・肩');
    const hasHipPain = painParts.includes('股関節');
    const hasLowBackPain = painParts.includes('腰');

    const hasArmRaiseQuestions = hasShoulderConcern || hasStraightNeck || hasShoulderFlexibility || hasShoulderOrNeckPain;
    const hasNeckMobilityQuestions = hasArmRaiseQuestions && fracturePart !== '首' && !hasNeckCondition;
    const hasWallGapQuestion = hasRoundBack || hasSwayBack || hasHipFlexibility || hasAnkleFlexibility || hasLowBackPain;
    const hasTrunkMobilityQuestions = hasWallGapQuestion && fracturePart !== '腰' && !hasBackCondition;
    const hasLungeQuestion = hasHipPain || hasHipSurgery || hasHipFlexibility || hasAnkleFlexibility;

    return {
      hasArmRaiseQuestions,
      hasLungeQuestion,
      hasNeckMobilityQuestions,
      hasQuestions: hasArmRaiseQuestions || hasWallGapQuestion || hasLungeQuestion,
      hasTrunkMobilityQuestions,
      hasWallGapQuestion,
    };
  };

  const isIndividualDiagnosisAnswered = () => {
    const context = getIndividualDiagnosisContext();
    if (!context.hasQuestions) return true;

    const neckAnswer = questionnaireAnswers['individualDiagnosis.neck'];
    const isNeckAnswered = Boolean(neckAnswer)
      && (neckAnswer === '問題なく動かせる'
        || neckAnswer === 'ほとんど動かせない'
        || Boolean(questionnaireAnswers['individualDiagnosis.neck.directions']));
    const trunkAnswer = questionnaireAnswers['individualDiagnosis.trunk'];
    const isTrunkAnswered = Boolean(trunkAnswer)
      && (trunkAnswer !== '動かしにくい' || Boolean(questionnaireAnswers['individualDiagnosis.trunk.difficultyDirection']))
      && (trunkAnswer !== '痛みがある' || Boolean(questionnaireAnswers['individualDiagnosis.trunk.painDirection']));
    const lungeAnswer = questionnaireAnswers['individualDiagnosis.lunge'];
    const isLungeAnswered = Boolean(lungeAnswer)
      && (!['少し突っ張る', '強く突っ張る', '痛みがある'].includes(lungeAnswer)
        || Boolean(questionnaireAnswers['individualDiagnosis.lunge.side']));

    const armLevel = questionnaireAnswers['individualDiagnosis.armRaise'];
    const armPain = questionnaireAnswers['individualDiagnosis.armRaise.pain'];
    const isArmAnswered = Boolean(armLevel)
      && (armPain !== 'はい' || Boolean(questionnaireAnswers['individualDiagnosis.armRaise.side']))
      && Boolean(armPain);

    return (!context.hasNeckMobilityQuestions || isNeckAnswered)
      && (!context.hasTrunkMobilityQuestions || isTrunkAnswered)
      && (!context.hasArmRaiseQuestions || isArmAnswered)
      && (!context.hasWallGapQuestion || Boolean(questionnaireAnswers['individualDiagnosis.wallGap']))
      && (!context.hasLungeQuestion || isLungeAnswered);
  };

  const getSafetyAndExerciseLoad = (): { safetyClass: SafetyClass; exerciseLoadLevel: ExerciseLoadLevel } => {
    const safetyItem = questionnaireItems.find((item) => item.id === 'safety');
    const hasSafetyBlockAnswer = Boolean(
      safetyItem?.kind === 'checklist'
      && safetyItem.questions.some((_, index) => questionnaireAnswers[`safety.${index}`] === 'はい'),
    );

    const medicalHistory = questionnaireAnswers['medicalHistory.options']?.split('|') ?? [];
    let medicalSafetyClass: SafetyClass = 'A';
    let medicalSafetyRank: 1 | 2 | 3 = 1;

    const promoteSafetyClass = (rank: SafetyClass) => {
      if (rank === 'C') {
        medicalSafetyClass = 'C';
        medicalSafetyRank = 3;
      }
      if (rank === 'B' && medicalSafetyRank < 3) {
        medicalSafetyClass = 'B';
        medicalSafetyRank = 2;
      }
    };

    if (medicalHistory.includes('高血圧')) {
      const systolic = Number(questionnaireAnswers['medicalHistory.hypertension.systolic'] ?? '0');
      const diastolic = Number(questionnaireAnswers['medicalHistory.hypertension.diastolic'] ?? '0');

      if (Number.isFinite(systolic) && systolic >= 160
        || Number.isFinite(diastolic) && diastolic >= 100) {
        promoteSafetyClass('C');
      } else if (
        Number.isFinite(systolic) && systolic >= 140
        || Number.isFinite(diastolic) && diastolic >= 90
      ) {
        promoteSafetyClass('B');
      }

      if (questionnaireAnswers['medicalHistory.hypertension.highPersistent'] === 'はい') {
        promoteSafetyClass('B');
      }
      if (questionnaireAnswers['medicalHistory.hypertension.symptoms'] === 'はい') {
        promoteSafetyClass('C');
      }
    }

    if (medicalHistory.includes('心疾患')) {
      if (questionnaireAnswers['medicalHistory.heartDisease.chestSymptoms'] === 'はい'
        || questionnaireAnswers['medicalHistory.heartDisease.exerciseSyncope'] === 'はい') {
        promoteSafetyClass('C');
      }
      if (questionnaireAnswers['medicalHistory.heartDisease.dyspnea'] === 'はい'
        || questionnaireAnswers['medicalHistory.heartDisease.palpitations'] === 'はい') {
        promoteSafetyClass('B');
      }
    }

    if (hasFractureSurgery
      && questionnaireAnswers['medicalHistory.fracture.pain'] === 'はい') {
      promoteSafetyClass('B');
    }

    if (hasSafetyBlockAnswer) {
      medicalSafetyClass = 'C';
      medicalSafetyRank = 3;
    }

    const painIntensity = Number(questionnaireAnswers['pain.intensity'] ?? '0');
    const hasPain = getPainPresence('pain') === 'はい';
    const hasIndividualPainOrLimitation =
      questionnaireAnswers['individualDiagnosis.neck'] === '痛みがある'
      || questionnaireAnswers['individualDiagnosis.neck'] === 'ほとんど動かせない'
      || questionnaireAnswers['individualDiagnosis.trunk'] === '痛みがある'
      || questionnaireAnswers['individualDiagnosis.trunk'] === '動かしにくい'
      || questionnaireAnswers['individualDiagnosis.armRaise.pain'] === 'はい'
      || questionnaireAnswers['individualDiagnosis.lunge'] === '強く突っ張る'
      || questionnaireAnswers['individualDiagnosis.lunge'] === '痛みがある'
      || questionnaireAnswers['individualDiagnosis.lunge'] === '動作が難しい';

    const bodyOptions = questionnaireAnswers['body.options']?.split('|') ?? [];
    const physicalFunctionFailures = [
      questionnaireAnswers['physicalCheck.0'],
      questionnaireAnswers['physicalCheck.1'],
      questionnaireAnswers['physicalCheck.2'],
      questionnaireAnswers['physicalCheck.3'],
    ].filter((answer) => answer === 'いいえ').length;
    const hasConditionRisk = hasPain
      || hasIndividualPainOrLimitation
      || physicalFunctionFailures >= 1
      || bodyOptions.includes('体力低下');

    const conditionNeedsB = hasPain && painIntensity >= 7
      || hasIndividualPainOrLimitation
      || physicalFunctionFailures >= 2
      || hasConditionRisk;
    const conditionSafetyRank = conditionNeedsB ? 2 : 1;
    const finalSafetyRank = Math.max(medicalSafetyRank, conditionSafetyRank);
    const conditionalSafetyClass: SafetyClass = finalSafetyRank === 3 ? 'C' : finalSafetyRank === 2 ? 'B' : 'A';

    let exerciseLoadLevel: ExerciseLoadLevel = 3;
    if (conditionalSafetyClass === 'C') {
      exerciseLoadLevel = 1;
    } else if (hasPain && painIntensity >= 7 || hasIndividualPainOrLimitation || physicalFunctionFailures >= 3) {
      exerciseLoadLevel = 1;
    } else if (hasPain && painIntensity >= 4 || physicalFunctionFailures >= 2) {
      exerciseLoadLevel = 2;
    } else if (physicalFunctionFailures >= 1 || questionnaireAnswers['exercise'] === 'ほとんどしていない') {
      exerciseLoadLevel = 2;
    } else if (questionnaireAnswers['exercise'] === '週に1〜2回') {
      exerciseLoadLevel = 3;
    } else if (questionnaireAnswers['exercise'] === '週に3回以上') {
      exerciseLoadLevel = 4;
    } else if (questionnaireAnswers['exercise'] === '毎日している') {
      exerciseLoadLevel = 5;
    }

    return { safetyClass: conditionalSafetyClass, exerciseLoadLevel };
  };

  const toggleMultiSelectOption = (itemId: string, option: string) => {
    toggleQuestionnaireList(`${itemId}.options`, option, option === '特になし');
  };

  const toggleQuestionnaireList = (key: string, option: string, isNoneOption = false) => {
    setQuestionnaireAnswers((current) => {
      const currentList = current[key] ? current[key].split('|') : [];
      const nextList = currentList.includes(option)
        ? currentList.filter((value) => value !== option)
        : isNoneOption
          ? [option]
          : [...currentList.filter((value) => value !== '特になし'), option];
      return { ...current, [key]: nextList.join('|') };
    });
  };

  const renderDiagnosisChoices = (key: string, options: readonly string[], multiple = false) => {
    const selectedOptions = questionnaireAnswers[key]?.split('|') ?? [];
    return <View style={styles.answerList}>
      {options.map((option) => {
        const isSelected = multiple ? selectedOptions.includes(option) : questionnaireAnswers[key] === option;
        return <Pressable key={option} accessibilityRole="button" accessibilityState={{ selected: isSelected }} onPress={() => multiple ? toggleQuestionnaireList(key, option) : setQuestionnaireAnswer(key, option)} style={[styles.answerButton, isSelected && styles.answerButtonSelected]}>
          <Text style={[styles.answerButtonText, isSelected && styles.answerButtonTextSelected]}>{option}</Text>
        </Pressable>;
      })}
    </View>;
  };

  const isQuestionnaireItemAnswered = (item: QuestionnaireItem): boolean => {
    switch (item.kind) {
      case 'single': {
        const selectedOption = questionnaireAnswers[item.id];
        const detailField = selectedOption ? item.detailFields?.[selectedOption] : undefined;
        return Boolean(selectedOption) && (!detailField || detailField.optional || Boolean(questionnaireAnswers[`${item.id}.${detailField.id}`]?.trim()));
      }
      case 'fields':
        return item.fields.every((field) => field.optional || Boolean(questionnaireAnswers[`${item.id}.${field.id}`]?.trim()));
      case 'individualDiagnosis':
        return isIndividualDiagnosisAnswered();
      case 'multiSelect': {
        const selected = questionnaireAnswers[`${item.id}.options`];
        const other = questionnaireAnswers[`${item.id}.other`];
        if (item.id === 'medicalHistory' && questionnaireAnswers['medicalHistory.fractureReviewRequired'] === 'true') return false;
        if (!selected && !other?.trim()) return false;
        if (item.id === 'medicalHistory' && selected?.split('|').includes('高血圧')) {
          const hypertensionAnswered = Boolean(
            questionnaireAnswers['medicalHistory.hypertension.medication']
            && questionnaireAnswers['medicalHistory.hypertension.systolic']?.trim()
            && questionnaireAnswers['medicalHistory.hypertension.diastolic']?.trim()
            && questionnaireAnswers['medicalHistory.hypertension.highPersistent']
            && questionnaireAnswers['medicalHistory.hypertension.symptoms'],
          );
          if (!hypertensionAnswered) return false;
        }
        if (item.id === 'medicalHistory' && selected?.split('|').includes('糖尿病')) {
          const diabetesStatusAnswered = Boolean(
            questionnaireAnswers['medicalHistory.diabetes.type']
            && questionnaireAnswers['medicalHistory.diabetes.treatment']
            && questionnaireAnswers['medicalHistory.diabetes.insulin']
            && questionnaireAnswers['medicalHistory.diabetes.medication']
            && questionnaireAnswers['medicalHistory.diabetes.complications'],
          );
          const complicationSelectionAnswered = questionnaireAnswers['medicalHistory.diabetes.complications'] !== 'はい'
            || Boolean(questionnaireAnswers['medicalHistory.diabetes.complicationTypes']);
          const diabetesComplicationDetailsAnswered = questionnaireAnswers['medicalHistory.diabetes.complications'] !== 'はい'
            || Boolean(
              questionnaireAnswers['medicalHistory.diabetes.footWounds']
              && questionnaireAnswers['medicalHistory.diabetes.lowBloodSugar'],
            );
          if (!diabetesStatusAnswered || !complicationSelectionAnswered || !diabetesComplicationDetailsAnswered) return false;
        }
        if (item.id === 'medicalHistory' && selected?.split('|').includes('心疾患')) {
          const heartDiseaseAnswered = Boolean(
            questionnaireAnswers['medicalHistory.heartDisease.treatment']
            && questionnaireAnswers['medicalHistory.heartDisease.medication']
            && questionnaireAnswers['medicalHistory.heartDisease.chestSymptoms']
            && questionnaireAnswers['medicalHistory.heartDisease.dyspnea']
            && questionnaireAnswers['medicalHistory.heartDisease.palpitations']
            && questionnaireAnswers['medicalHistory.heartDisease.exerciseSyncope'],
          );
          if (!heartDiseaseAnswered) return false;
        }
        if (item.id === 'medicalHistory' && selected?.split('|').includes('骨折歴')) {
          const fractureHistoryAnswered = Boolean(
            questionnaireAnswers['medicalHistory.fracture.part']
            && questionnaireAnswers['medicalHistory.fracture.surgery']
            && questionnaireAnswers['medicalHistory.fracture.followUp']
            && questionnaireAnswers['medicalHistory.fracture.pain'],
          );
          if (!fractureHistoryAnswered) return false;
        }
        if (item.postureParts && selected?.split('|').includes('姿勢') && !questionnaireAnswers[`${item.id}.postureParts`]) {
          return false;
        }
        if (item.flexibilityParts && selected?.split('|').includes('柔軟性の低下')) {
          const selectedParts = questionnaireAnswers[`${item.id}.flexibilityParts`]?.split('|') ?? [];
          return item.flexibilityParts.some((part) => selectedParts.includes(part));
        }
        return true;
      }
      case 'painDetail': {
        const presence = getPainPresence(item.id);
        if (presence === 'いいえ') return true;
        if (presence !== 'はい') return false;
        const timing = questionnaireAnswers[`${item.id}.timing`];
        return Boolean(
          questionnaireAnswers[`${item.id}.part`]?.trim()
          && questionnaireAnswers[`${item.id}.side`]
          && questionnaireAnswers[`${item.id}.intensity`]
          && timing
          && (timing !== '動作時' || questionnaireAnswers[`${item.id}.aggravatingMovement`]?.trim())
          && questionnaireAnswers[`${item.id}.onset.value`]?.trim()
          && questionnaireAnswers[`${item.id}.onset.unit`],
        );
      }
      case 'checklist':
        return item.questions.every((_, index) => {
          const questionKey = `${item.id}.${index}`;
          return (questionKey === sitUpQuestionKey && hideSitUpQuestion) || Boolean(questionnaireAnswers[questionKey]);
        })
          && (item.id !== 'physicalCheck' || hideSitUpQuestion || questionnaireAnswers[sitUpQuestionKey] !== 'はい' || Boolean(questionnaireAnswers[sitUpLevelKey]))
          && (!item.photos
            || questionnaireAnswers[`${item.id}.photosLater`] === 'true'
            || item.photos.every((photo) => Boolean(questionnaireAnswers[`${item.id}.${photo.id}`])));
      default:
        return false;
    }
  };

  const getExercisePlan = () => {
    const { safetyClass, exerciseLoadLevel } = getSafetyAndExerciseLoad();
    const bodyOptions = questionnaireAnswers['body.options']?.split('|') ?? [];
    const postureParts = questionnaireAnswers['body.postureParts']?.split('|') ?? [];
    const flexibilityParts = questionnaireAnswers['body.flexibilityParts']?.split('|') ?? [];
    const surgeryRestrictions: { category: string; title: string; detail: string; duration: string }[] = [];

    if (fractureSurgeryPart === '首') {
      surgeryRestrictions.push({
        category: '手術歴',
        title: '首を曲げる・反る・捩じる動作を避ける',
        detail: '首への負担が高まる首屈曲、首後屈、首回旋を行わないでください。',
        duration: '運動中も確認',
      });
    } else if (fractureSurgeryPart === '腰') {
      surgeryRestrictions.push({
        category: '手術歴',
        title: '腰を曲げる・反る・捩じる動作を避ける',
        detail: '腰屈曲、腰後屈、腰回旋が生じる運動は行わないでください。',
        duration: '運動中も確認',
      });
    } else if (fractureSurgeryPart === '股関節') {
      surgeryRestrictions.push({
        category: '手術歴',
        title: '股関節内旋を避ける',
        detail: '膝やつま先が内側へ向かう股関節内旋を生じないよう、脚の向きを一定に保ちます。',
        duration: '運動中も確認',
      });
    }

    if (safetyClass === 'C') {
      return [
        { category: '安全確認', title: '運動は保留', detail: '運動を始める前に、かかりつけ医または医療機関へ相談してください。', duration: '相談を優先' },
        { category: '確認事項', title: '症状の記録', detail: '胸の痛み、息切れ、めまい、痛みやしびれがあれば記録してお伝えください。', duration: '記録する' },
        ...surgeryRestrictions,
      ];
    }

    const menus: { category: string; title: string; detail: string; duration: string }[] = [
      {
        category: 'ウォームアップ',
        title: '椅子座位での呼吸と軽い体操',
        detail: '鼻からゆっくり吸い、口から吐く呼吸を5回。肩をゆっくり回します。',
        duration: '5分',
      },
    ];

    if (bodyOptions.includes('肩こり') || flexibilityParts.includes('肩関節')) {
      menus.push({
        category: '肩・首',
        title: '壁押し／腕のゆっくり上げ下げ',
        detail: '壁に両手を置き、痛みのない範囲で腕を上下に動かします。',
        duration: exerciseLoadLevel <= 2 ? '1セット × 8回' : '2セット × 10回',
      });
    }

    if (postureParts.includes('猫背') || postureParts.includes('反り腰') || bodyOptions.includes('姿勢')) {
      menus.push({
        category: '姿勢・体幹',
        title: '椅子座位での胸を開く体操',
        detail: '背筋を伸ばし、肩甲骨を軽く寄せます。反り腰がある場合は骨盤をゆっくり立てます。',
        duration: exerciseLoadLevel <= 2 ? '1セット × 10回' : '2セット × 10回',
      });
    }

    if (flexibilityParts.includes('股関節') || flexibilityParts.includes('足関節') || postureParts.includes('反り腰')) {
      menus.push({
        category: '下肢',
        title: 'ランジ姿勢の軽いストレッチ',
        detail: '手すりを持ち、痛みや強い突っ張りのない範囲で片脚ずつ後ろ脚を伸ばします。',
        duration: '片脚20〜30秒',
      });
    }

    if (menus.length === 1) {
      menus.push({
        category: '全身',
        title: '室内ウォーキング',
        detail: '安全な場所をゆっくり往復し、息が弾みすぎないペースで歩きます。',
        duration: exerciseLoadLevel <= 2 ? '5分' : exerciseLoadLevel >= 4 ? '15分' : '10分',
      });
    }

    menus.push({
      category: 'クールダウン',
      title: '座ってゆっくり呼吸',
      detail: '動きを止めて足元を確認し、息を整えて終了します。',
      duration: '5分',
    });
    menus.push(...surgeryRestrictions);

    return menus;
  };

  const goToNextQuestionnaireItem = () => {
    if (selectedQuestionnaireItemId === individualDiagnosisPageId) {
      setSelectedQuestionnaireItemId(null);
      return;
    }
    const currentIndex = questionnaireItems.findIndex((item) => item.id === selectedQuestionnaireItemId);
    const nextItem = questionnaireItems[currentIndex + 1];
    setSelectedQuestionnaireItemId(nextItem ? nextItem.id : null);
  };

  const updateRegistration = (field: keyof RegistrationFields, value: string) => {
    setRegistration((current) => ({ ...current, [field]: value }));
  };

  const takePosturePhoto = async (itemId: string, photoId: string) => {
    console.log('takePosturePhoto: pressed', photoId);
    try {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      console.log('takePosturePhoto: permission result', permission);
      if (!permission.granted) {
        setMessage('姿勢の撮影にはカメラの許可が必要です。');
        return;
      }

      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        quality: 0.8,
      });
      console.log('takePosturePhoto: launchCameraAsync result', result.canceled);
      if (!result.canceled) {
        setQuestionnaireAnswer(`${itemId}.${photoId}`, result.assets[0].uri);
        setMessage('');
      }
    } catch (err) {
      console.error('takePosturePhoto error:', err);
      setMessage('カメラの起動に失敗しました。');
    }
  };

  const pickPosturePhoto = async (itemId: string, photoId: string) => {
    console.log('pickPosturePhoto: pressed', photoId);
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      console.log('pickPosturePhoto: permission result', permission);
      if (!permission.granted) {
        setMessage('写真の選択にはカメラロールへのアクセス許可が必要です。');
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.8,
      });
      console.log('pickPosturePhoto: launchImageLibraryAsync result', result.canceled);
      if (!result.canceled) {
        setQuestionnaireAnswer(`${itemId}.${photoId}`, result.assets[0].uri);
        setMessage('');
      }
    } catch (err) {
      console.error('pickPosturePhoto error:', err);
      setMessage('カメラロールからの選択に失敗しました。');
    }
  };

  const handleRegistration = async () => {
    const hasEmptyField = Object.values(registration).some((value) => !value.trim());
    if (hasEmptyField || !gender) {
      setMessage('すべての項目を入力してください。');
      return;
    }

    if (registration.email !== registration.emailConfirmation) {
      setMessage('メールアドレスが一致しません。');
      return;
    }

    if (!/^(?=.*[A-Z])(?=.*[a-z])(?=.*\d).{8,}$/.test(registration.password)) {
      setMessage('パスワードは英大文字・英小文字・数字をそれぞれ含む8文字以上で入力してください。');
      return;
    }

    if (registration.password !== registration.passwordConfirmation) {
      setMessage('パスワードが一致しません。');
      return;
    }

    if (!supabase) {
      setMessage('登録サービスの設定が完了していません。');
      return;
    }

    setMessage('');
    const { data, error } = await supabase.auth.signUp({
      email: registration.email.trim(),
      password: registration.password,
      options: {
        emailRedirectTo: authRedirectUrl,
        data: {
          birth_date: `${registration.birthYear}-${registration.birthMonth.padStart(2, '0')}-${registration.birthDay.padStart(2, '0')}`,
          full_name: `${registration.lastName.trim()} ${registration.firstName.trim()}`,
          full_name_kana: `${registration.lastNameKana.trim()} ${registration.firstNameKana.trim()}`,
          gender,
        },
      },
    });

    if (error) {
      console.error('signUp error:', error.message, error.status);
      setMessage(error.message);
      return;
    }

    if (!data.session) {
      console.log('signUp succeeded without session, user:', data.user?.id, 'identities:', data.user?.identities?.length);
      setMessage('確認メールを送信しました。メールを確認してからログインしてください。');
      setScreen('login');
      return;
    }

    setScreen('questionnaire');
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="dark" />
      {isSafetyCheckBlocked() ? <View style={styles.safetyBlockedContainer}>
        <ScrollView contentContainerStyle={styles.safetyBlockedContent}>
          <View style={styles.safetyBlockedCard}>
            <Ionicons color="#C0392B" name="warning-outline" size={42} />
            <Text style={styles.safetyBlockedTitle}>安全確認について</Text>
            <Text style={styles.safetyBlockedText}>問診へのご回答ありがとうございます。{'\n\n'}今回の安全確認において、運動を行う際に注意が必要な項目に該当しました。{'\n'}本アプリでは、皆さまに安全にセルフケアを行っていただくことを大切にしているため、今回はセルフケアメニューのご利用をお控えいただいております。{'\n'}お身体の状態について、かかりつけ医または医療機関にご相談いただき、運動を行っても問題ないかご確認ください。{'\n'}ご理解いただきますよう、お願いいたします。</Text>
          </View>
          <Pressable accessibilityRole="button" onPress={returnToQuestionnaire} style={({ pressed }) => [styles.safetyReturnButton, pressed && styles.pressed]}>
            <Text style={styles.safetyReturnButtonText}>問診に戻る</Text>
          </Pressable>
        </ScrollView>
      </View> : <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.keyboardAvoidingView}>
        {screen === 'questionnaire' ? <ScrollView contentContainerStyle={styles.questionnaireContent} keyboardShouldPersistTaps="handled">
          <View style={styles.questionnaireHeader}>
            <View>
              <Text style={styles.questionnaireEyebrow}>MYREHA / PROFILE</Text>
              <Text style={styles.questionnaireTitle}>{selectedQuestionnaireItem ? selectedQuestionnaireItem.title : 'あなたのことを教えてください'}</Text>
            </View>
            <Text style={styles.questionnaireCount}>{questionnaireItems.filter(isQuestionnaireItemAnswered).length}/{questionnaireItems.length}</Text>
          </View>
          <Text style={styles.questionnaireDescription}>{selectedQuestionnaireItem ? '当てはまるものを選んでください。' : '回答したい項目を選んでください。'}</Text>
          {selectedQuestionnaireItem ? <>
            <Pressable accessibilityRole="button" onPress={() => setSelectedQuestionnaireItemId(null)} style={styles.questionnaireBackButton}>
              <Ionicons color={colors.mainText} name="chevron-back" size={18} />
              <Text style={styles.questionnaireBackButtonText}>項目一覧に戻る</Text>
            </Pressable>
            <View style={[styles.questionnaireCard, isQuestionnaireItemAnswered(selectedQuestionnaireItem) && styles.questionnaireCardAnswered]}>
              <View style={styles.questionnaireCardHeader}>
                <Text style={styles.questionnaireNumber}>QUESTION</Text>
                {isQuestionnaireItemAnswered(selectedQuestionnaireItem) ? <Text style={styles.answeredLabel}>回答済み</Text> : null}
              </View>

              {selectedQuestionnaireItem.id === 'safety' ? <View style={styles.safetyNotice}>
                <Text style={styles.safetyNoticeText}>本アプリでは、安全にセルフケアを行っていただくため、運動に関する安全確認を実施しています。{'\n'}問診の結果、運動を行う際に注意が必要な項目に1つでも該当した場合は、安全を考慮し、セルフケアメニューをご利用いただけない場合があります。{'\n'}あらかじめご了承ください。</Text>
              </View> : null}

              {selectedQuestionnaireItem.kind === 'single' ? <View style={styles.answerList}>
                {selectedQuestionnaireItem.options.map((option) => {
                  const isSelected = questionnaireAnswers[selectedQuestionnaireItem.id] === option;
                  const detailField = selectedQuestionnaireItem.detailFields?.[option];
                  const detailKey = detailField ? `${selectedQuestionnaireItem.id}.${detailField.id}` : '';
                  return <View key={option}>
                    <Pressable accessibilityRole="button" accessibilityState={{ selected: isSelected }} onPress={() => setQuestionnaireAnswer(selectedQuestionnaireItem.id, option)} style={[styles.answerButton, isSelected && styles.answerButtonSelected]}>
                      <Text style={[styles.answerButtonText, isSelected && styles.answerButtonTextSelected]}>{option}</Text>
                    </Pressable>
                    {isSelected && detailField ? <View style={[styles.questionnaireMeasurement, styles.additionalConcernBlock]}>
                      <Text style={styles.questionnaireMeasurementLabel}>{detailField.label}</Text>
                      <View style={styles.questionnaireMeasurementInputRow}>
                        <TextInput keyboardType={detailField.keyboardType ?? 'default'} onChangeText={(value) => setQuestionnaireAnswer(detailKey, value)} placeholder={detailField.placeholder ?? ''} placeholderTextColor={colors.subText} style={styles.questionnaireMeasurementInput} value={questionnaireAnswers[detailKey] ?? ''} />
                        {detailField.unit ? <Text style={styles.questionnaireUnit}>{detailField.unit}</Text> : null}
                      </View>
                    </View> : null}
                  </View>;
                })}
              </View> : null}

              {selectedQuestionnaireItem.kind === 'fields' ? <View style={styles.fieldList}>
                {selectedQuestionnaireItem.fields.map((field) => {
                  const fieldKey = `${selectedQuestionnaireItem.id}.${field.id}`;
                  if (field.options) {
                    return <View key={field.id} style={styles.fieldBlock}>
                      <Text style={styles.questionnaireMeasurementLabel}>{field.label}</Text>
                      <View style={styles.answerList}>
                        {field.options.map((option) => <Pressable key={option} accessibilityRole="button" onPress={() => setQuestionnaireAnswer(fieldKey, option)} style={[styles.answerButton, questionnaireAnswers[fieldKey] === option && styles.answerButtonSelected]}>
                          <Text style={[styles.answerButtonText, questionnaireAnswers[fieldKey] === option && styles.answerButtonTextSelected]}>{option}</Text>
                        </Pressable>)}
                      </View>
                    </View>;
                  }
                  return <View key={field.id} style={styles.questionnaireMeasurement}>
                    <Text style={styles.questionnaireMeasurementLabel}>{field.label}{field.optional ? '（任意）' : ''}</Text>
                    <View style={styles.questionnaireMeasurementInputRow}>
                      <TextInput keyboardType={field.keyboardType ?? 'default'} onChangeText={(value) => setQuestionnaireAnswer(fieldKey, value)} placeholder={field.placeholder ?? ''} placeholderTextColor={colors.subText} style={styles.questionnaireMeasurementInput} value={questionnaireAnswers[fieldKey] ?? ''} />
                      {field.unit ? <Text style={styles.questionnaireUnit}>{field.unit}</Text> : null}
                    </View>
                  </View>;
                })}
              </View> : null}

              {selectedQuestionnaireItem.kind === 'multiSelect' ? <>
                {selectedQuestionnaireItem.id === 'medicalHistory' && questionnaireAnswers['medicalHistory.fractureReviewRequired'] === 'true' ? <View style={styles.fieldBlock}>
                  <Text style={styles.questionnaireMeasurementLabel}>以前の手術歴は骨折歴に自動変換されません。既往歴の選択内容を確認してください。</Text>
                  <Pressable accessibilityRole="button" onPress={() => setQuestionnaireAnswer('medicalHistory.fractureReviewRequired', 'true')} style={styles.answerButton}>
                    <Text style={styles.answerButtonText}>既往歴の回答を確認しました</Text>
                  </Pressable>
                </View> : null}
                <View style={styles.answerList}>
                  {selectedQuestionnaireItem.options.map((option) => {
                    const optionsKey = `${selectedQuestionnaireItem.id}.options`;
                    const selectedList = questionnaireAnswers[optionsKey] ? questionnaireAnswers[optionsKey].split('|') : [];
                    const isSelected = selectedList.includes(option);
                    return <View key={option}>
                      <Pressable accessibilityRole="button" accessibilityState={{ selected: isSelected }} onPress={() => toggleMultiSelectOption(selectedQuestionnaireItem.id, option)} style={[styles.answerButton, isSelected && styles.answerButtonSelected]}>
                        <Text style={[styles.answerButtonText, isSelected && styles.answerButtonTextSelected]}>{option}</Text>
                      </Pressable>
                      {option === '姿勢' && selectedQuestionnaireItem.postureParts && isSelected ? <View style={[styles.questionnaireMeasurement, styles.additionalConcernBlock]}>
                        <Text style={styles.questionnaireMeasurementLabel}>気になる姿勢（複数選択）</Text>
                        <View style={styles.answerList}>
                          {selectedQuestionnaireItem.postureParts.map((part) => {
                            const partsKey = `${selectedQuestionnaireItem.id}.postureParts`;
                            const selectedParts = questionnaireAnswers[partsKey] ? questionnaireAnswers[partsKey].split('|') : [];
                            const isPartSelected = selectedParts.includes(part);
                            return <Pressable key={part} accessibilityRole="button" accessibilityState={{ selected: isPartSelected }} onPress={() => toggleQuestionnaireList(partsKey, part)} style={[styles.answerButton, isPartSelected && styles.answerButtonSelected]}>
                              <Text style={[styles.answerButtonText, isPartSelected && styles.answerButtonTextSelected]}>{part}</Text>
                            </Pressable>;
                          })}
                        </View>
                      </View> : null}
                      {option === '柔軟性の低下' && selectedQuestionnaireItem.flexibilityParts && isSelected ? <View style={[styles.questionnaireMeasurement, styles.additionalConcernBlock]}>
                        <Text style={styles.questionnaireMeasurementLabel}>気になる部位（複数選択）</Text>
                        <View style={styles.answerList}>
                          {selectedQuestionnaireItem.flexibilityParts.map((part) => {
                            const partsKey = `${selectedQuestionnaireItem.id}.flexibilityParts`;
                            const selectedParts = questionnaireAnswers[partsKey] ? questionnaireAnswers[partsKey].split('|') : [];
                            const isPartSelected = selectedParts.includes(part);
                            return <Pressable key={part} accessibilityRole="button" accessibilityState={{ selected: isPartSelected }} onPress={() => toggleQuestionnaireList(partsKey, part)} style={[styles.answerButton, isPartSelected && styles.answerButtonSelected]}>
                              <Text style={[styles.answerButtonText, isPartSelected && styles.answerButtonTextSelected]}>{part}</Text>
                            </Pressable>;
                          })}
                        </View>
                      </View> : null}
                      {option === '高血圧' && selectedQuestionnaireItem.id === 'medicalHistory' && isSelected ? <View style={[styles.questionnaireMeasurement, styles.additionalConcernBlock]}>
                        <Text style={styles.questionnaireMeasurementLabel}>現在、血圧を下げる薬を服用していますか？</Text>
                        {renderDiagnosisChoices('medicalHistory.hypertension.medication', ['はい', 'いいえ'])}

                        <Text style={[styles.questionnaireMeasurementLabel, styles.hypertensionQuestionSpacing]}>最近の血圧はどの程度ですか？</Text>
                        <View style={styles.hypertensionBloodPressureRow}>
                          <View style={styles.hypertensionBloodPressureField}>
                            <Text style={styles.hypertensionBloodPressureLabel}>上</Text>
                            <TextInput keyboardType="number-pad" onChangeText={(value) => setQuestionnaireAnswer('medicalHistory.hypertension.systolic', value)} placeholder="例：120" placeholderTextColor={colors.subText} style={styles.hypertensionBloodPressureInput} value={questionnaireAnswers['medicalHistory.hypertension.systolic'] ?? ''} />
                            <Text style={styles.hypertensionBloodPressureUnit}>mmHg</Text>
                          </View>
                          <View style={styles.hypertensionBloodPressureField}>
                            <Text style={styles.hypertensionBloodPressureLabel}>下</Text>
                            <TextInput keyboardType="number-pad" onChangeText={(value) => setQuestionnaireAnswer('medicalHistory.hypertension.diastolic', value)} placeholder="例：80" placeholderTextColor={colors.subText} style={styles.hypertensionBloodPressureInput} value={questionnaireAnswers['medicalHistory.hypertension.diastolic'] ?? ''} />
                            <Text style={styles.hypertensionBloodPressureUnit}>mmHg</Text>
                          </View>
                        </View>

                        <Text style={[styles.questionnaireMeasurementLabel, styles.hypertensionQuestionSpacing]}>最近、血圧が高い状態が続いていますか？</Text>
                        {renderDiagnosisChoices('medicalHistory.hypertension.highPersistent', ['はい', 'いいえ', 'わからない'])}

                        <Text style={[styles.questionnaireMeasurementLabel, styles.hypertensionQuestionSpacing]}>運動中に頭痛、めまい、動悸などを感じることがありますか？</Text>
                        {renderDiagnosisChoices('medicalHistory.hypertension.symptoms', ['はい', 'いいえ'])}
                      </View> : null}
                      {option === '糖尿病' && selectedQuestionnaireItem.id === 'medicalHistory' && isSelected ? <View style={[styles.questionnaireMeasurement, styles.additionalConcernBlock]}>
                        <Text style={styles.questionnaireMeasurementLabel}>糖尿病の種類を教えてください。</Text>
                        {renderDiagnosisChoices('medicalHistory.diabetes.type', ['1型', '2型', 'その他', 'わからない'])}

                        <Text style={[styles.questionnaireMeasurementLabel, styles.hypertensionQuestionSpacing]}>現在、糖尿病の治療を受けていますか？</Text>
                        {renderDiagnosisChoices('medicalHistory.diabetes.treatment', ['はい', 'いいえ'])}

                        <Text style={[styles.questionnaireMeasurementLabel, styles.hypertensionQuestionSpacing]}>インスリン注射を使用していますか？</Text>
                        {renderDiagnosisChoices('medicalHistory.diabetes.insulin', ['はい', 'いいえ'])}

                        <Text style={[styles.questionnaireMeasurementLabel, styles.hypertensionQuestionSpacing]}>血糖値を下げる薬を服用していますか？</Text>
                        {renderDiagnosisChoices('medicalHistory.diabetes.medication', ['はい', 'いいえ'])}

                        <Text style={[styles.questionnaireMeasurementLabel, styles.hypertensionQuestionSpacing]}>糖尿病による合併症がありますか？</Text>
                        {renderDiagnosisChoices('medicalHistory.diabetes.complications', ['はい', 'いいえ', 'わからない'])}
                        {questionnaireAnswers['medicalHistory.diabetes.complications'] === 'はい' ? <View style={styles.additionalConcernBlock}>
                          <Text style={styles.questionnaireMeasurementLabel}>合併症の確認（複数選択）</Text>
                          {renderDiagnosisChoices('medicalHistory.diabetes.complicationTypes', [
                            '糖尿病網膜症（目の合併症）',
                            '糖尿病腎症（腎臓の合併症）',
                            '糖尿病神経障害（手足のしびれなど）',
                            '自律神経障害',
                            'その他',
                            'わからない',
                          ], true)}
                        </View> : null}

                        {questionnaireAnswers['medicalHistory.diabetes.complications'] === 'はい' ? <>
                          <Text style={[styles.questionnaireMeasurementLabel, styles.hypertensionQuestionSpacing]}>足に傷や潰瘍がありますか？</Text>
                          {renderDiagnosisChoices('medicalHistory.diabetes.footWounds', ['はい', 'いいえ'])}

                          <Text style={[styles.questionnaireMeasurementLabel, styles.hypertensionQuestionSpacing]}>運動中に低血糖を起こしたことがありますか？</Text>
                          {renderDiagnosisChoices('medicalHistory.diabetes.lowBloodSugar', ['はい', 'いいえ'])}
                        </> : null}
                      </View> : null}
                      {option === '心疾患' && selectedQuestionnaireItem.id === 'medicalHistory' && isSelected ? <View style={[styles.questionnaireMeasurement, styles.additionalConcernBlock]}>
                        <Text style={styles.questionnaireMeasurementLabel}>現在、心疾患の治療を受けていますか？</Text>
                        {renderDiagnosisChoices('medicalHistory.heartDisease.treatment', ['はい', 'いいえ'])}

                        <Text style={[styles.questionnaireMeasurementLabel, styles.hypertensionQuestionSpacing]}>心臓に関する薬を服用していますか？</Text>
                        {renderDiagnosisChoices('medicalHistory.heartDisease.medication', ['はい', 'いいえ'])}

                        <Text style={[styles.questionnaireMeasurementLabel, styles.hypertensionQuestionSpacing]}>最近、胸の痛みや圧迫感を感じることがありますか？</Text>
                        {renderDiagnosisChoices('medicalHistory.heartDisease.chestSymptoms', ['はい', 'いいえ'])}

                        <Text style={[styles.questionnaireMeasurementLabel, styles.hypertensionQuestionSpacing]}>日常生活で息切れを感じることがありますか？</Text>
                        {renderDiagnosisChoices('medicalHistory.heartDisease.dyspnea', ['はい', 'いいえ'])}

                        <Text style={[styles.questionnaireMeasurementLabel, styles.hypertensionQuestionSpacing]}>動悸や脈の乱れを感じることがありますか？</Text>
                        {renderDiagnosisChoices('medicalHistory.heartDisease.palpitations', ['はい', 'いいえ'])}

                        <Text style={[styles.questionnaireMeasurementLabel, styles.hypertensionQuestionSpacing]}>過去に運動中に意識を失ったことがありますか？</Text>
                        {renderDiagnosisChoices('medicalHistory.heartDisease.exerciseSyncope', ['はい', 'いいえ'])}
                      </View> : null}
                      {option === '骨折歴' && selectedQuestionnaireItem.id === 'medicalHistory' && isSelected ? <View style={[styles.questionnaireMeasurement, styles.additionalConcernBlock]}>
                        <Text style={styles.questionnaireMeasurementLabel}>どの部位を骨折したことがありますか？</Text>
                        {renderDiagnosisChoices('medicalHistory.fracture.part', ['首', '肩', '腕', '腰', '股関節', '膝', 'その他'])}

                        <Text style={[styles.questionnaireMeasurementLabel, styles.hypertensionQuestionSpacing]}>手術したことがありますか？</Text>
                        {renderDiagnosisChoices('medicalHistory.fracture.surgery', ['はい', 'いいえ'])}

                        <Text style={[styles.questionnaireMeasurementLabel, styles.hypertensionQuestionSpacing]}>現在も通院やリハビリを受けていますか？</Text>
                        {renderDiagnosisChoices('medicalHistory.fracture.followUp', ['はい', 'いいえ'])}

                        <Text style={[styles.questionnaireMeasurementLabel, styles.hypertensionQuestionSpacing]}>現在、骨折した部位に痛みや違和感がありますか？</Text>
                        {renderDiagnosisChoices('medicalHistory.fracture.pain', ['はい', 'いいえ'])}
                      </View> : null}
                    </View>;
                  })}
                </View>
                {selectedQuestionnaireItem.id === 'medicalHistory' ? <View style={styles.questionnaireMeasurement}>
                  <Text style={styles.questionnaireMeasurementLabel}>その他（自由記入）</Text>
                  <TextInput onChangeText={(value) => setQuestionnaireAnswer(`${selectedQuestionnaireItem.id}.other`, value)} placeholder="該当する内容があれば入力してください" placeholderTextColor={colors.subText} style={styles.questionnaireFreeTextInput} value={questionnaireAnswers[`${selectedQuestionnaireItem.id}.other`] ?? ''} />
                </View> : null}
              </> : null}

              {selectedQuestionnaireItem.kind === 'painDetail' ? <>
                <Text style={styles.questionnaireMeasurementLabel}>痛みはありますか？</Text>
                <View style={[styles.checklistAnswerRow, styles.painPresenceRow]}>
                  {['はい', 'いいえ'].map((option) => <Pressable key={option} accessibilityRole="button" accessibilityState={{ selected: getPainPresence(selectedQuestionnaireItem.id) === option }} onPress={() => setPainPresence(selectedQuestionnaireItem.id, option)} style={[styles.checklistOptionButton, getPainPresence(selectedQuestionnaireItem.id) === option && styles.answerButtonSelected]}>
                    <Text style={[styles.answerButtonText, getPainPresence(selectedQuestionnaireItem.id) === option && styles.answerButtonTextSelected]}>{option}</Text>
                  </Pressable>)}
                </View>
                {getPainPresence(selectedQuestionnaireItem.id) === 'はい' ? <>
                <Text style={styles.questionnaireMeasurementLabel}>痛みの部位</Text>
                <View style={styles.answerList}>
                  {selectedQuestionnaireItem.parts.map((part) => {
                    const selectedParts = questionnaireAnswers[`${selectedQuestionnaireItem.id}.part`]?.split('|') ?? [];
                    const isSelected = selectedParts.includes(part);
                    return <Pressable key={part} accessibilityRole="checkbox" accessibilityState={{ checked: isSelected }} onPress={() => toggleQuestionnaireList(`${selectedQuestionnaireItem.id}.part`, part)} style={[styles.answerButton, isSelected && styles.answerButtonSelected]}>
                      <Text style={[styles.answerButtonText, isSelected && styles.answerButtonTextSelected]}>{part}</Text>
                    </Pressable>;
                  })}
                </View>
                <Text style={[styles.questionnaireMeasurementLabel, styles.painSectionSpacing]}>どちら側が痛いですか？</Text>
                <View style={styles.answerList}>
                  {['左側', '右側', '両側'].map((side) => <Pressable key={side} accessibilityRole="button" onPress={() => setQuestionnaireAnswer(`${selectedQuestionnaireItem.id}.side`, side)} style={[styles.answerButton, questionnaireAnswers[`${selectedQuestionnaireItem.id}.side`] === side && styles.answerButtonSelected]}>
                    <Text style={[styles.answerButtonText, questionnaireAnswers[`${selectedQuestionnaireItem.id}.side`] === side && styles.answerButtonTextSelected]}>{side}</Text>
                  </Pressable>)}
                </View>
                <Text style={[styles.questionnaireMeasurementLabel, styles.painSectionSpacing]}>痛みの強さ（0〜10）</Text>
                <View style={styles.painScaleRow}>
                  {selectedQuestionnaireItem.intensityLevels.map((level) => <Pressable key={level} accessibilityRole="button" onPress={() => setQuestionnaireAnswer(`${selectedQuestionnaireItem.id}.intensity`, level)} style={[styles.painScaleButton, questionnaireAnswers[`${selectedQuestionnaireItem.id}.intensity`] === level && styles.answerButtonSelected]}>
                    <Text style={[styles.answerButtonText, questionnaireAnswers[`${selectedQuestionnaireItem.id}.intensity`] === level && styles.answerButtonTextSelected]}>{level}</Text>
                  </Pressable>)}
                </View>
                <Text style={[styles.questionnaireMeasurementLabel, styles.painSectionSpacing]}>発症・悪化のタイミング</Text>
                <View style={styles.answerList}>
                  {selectedQuestionnaireItem.timings.map((timing) => <View key={timing}>
                    <Pressable accessibilityRole="button" onPress={() => setQuestionnaireAnswer(`${selectedQuestionnaireItem.id}.timing`, timing)} style={[styles.answerButton, questionnaireAnswers[`${selectedQuestionnaireItem.id}.timing`] === timing && styles.answerButtonSelected]}>
                      <Text style={[styles.answerButtonText, questionnaireAnswers[`${selectedQuestionnaireItem.id}.timing`] === timing && styles.answerButtonTextSelected]}>{timing}</Text>
                    </Pressable>
                    {timing === '動作時' && questionnaireAnswers[`${selectedQuestionnaireItem.id}.timing`] === '動作時' ? <View style={[styles.questionnaireMeasurement, styles.additionalConcernBlock]}>
                      <Text style={styles.questionnaireMeasurementLabel}>何をすると悪化する？</Text>
                      <TextInput multiline onChangeText={(value) => setQuestionnaireAnswer(`${selectedQuestionnaireItem.id}.aggravatingMovement`, value)} placeholder="例：階段を上ると痛い" placeholderTextColor={colors.subText} style={styles.questionnaireFreeTextInput} value={questionnaireAnswers[`${selectedQuestionnaireItem.id}.aggravatingMovement`] ?? ''} />
                    </View> : null}
                  </View>)}
                </View>
                <View style={[styles.questionnaireMeasurement, styles.painOnsetBlock]}>
                  <Text style={styles.questionnaireMeasurementLabel}>いつから痛い？</Text>
                  <View style={styles.questionnaireMeasurementInputRow}>
                    <TextInput keyboardType="number-pad" onChangeText={(value) => setQuestionnaireAnswer(`${selectedQuestionnaireItem.id}.onset.value`, value)} placeholder="数字を入力" placeholderTextColor={colors.subText} style={styles.painOnsetInput} value={questionnaireAnswers[`${selectedQuestionnaireItem.id}.onset.value`] ?? ''} />
                    <Text style={styles.questionnaireUnit}>前から</Text>
                  </View>
                  <View style={[styles.answerList, styles.painOnsetUnitList]}>
                    {[
                      ['years', '年'],
                      ['months', 'カ月'],
                      ['days', '日'],
                    ].map(([unit, label]) => <Pressable key={unit} accessibilityRole="button" accessibilityState={{ selected: questionnaireAnswers[`${selectedQuestionnaireItem.id}.onset.unit`] === unit }} onPress={() => setQuestionnaireAnswer(`${selectedQuestionnaireItem.id}.onset.unit`, unit)} style={[styles.answerButton, questionnaireAnswers[`${selectedQuestionnaireItem.id}.onset.unit`] === unit && styles.answerButtonSelected]}>
                      <Text style={[styles.answerButtonText, questionnaireAnswers[`${selectedQuestionnaireItem.id}.onset.unit`] === unit && styles.answerButtonTextSelected]}>{label}</Text>
                    </Pressable>)}
                  </View>
                </View>
                </> : null}
              </> : null}

              {selectedQuestionnaireItem.kind === 'individualDiagnosis' ? (() => {
                const context = getIndividualDiagnosisContext();
                const diagnosisResult = isIndividualDiagnosisAnswered() ? getSafetyAndExerciseLoad() : null;
                const loadDescriptions: Record<ExerciseLoadLevel, string> = {
                  1: 'レベル1：安全確認優先・低負荷から開始',
                  2: 'レベル2：軽負荷',
                  3: 'レベル3：標準負荷',
                  4: 'レベル4：やや高負荷',
                  5: 'レベル5：高負荷',
                };
                const movementAnswers = ['問題なく動かせる', '動かしにくい', '痛みがある', 'ほとんど動かせない'];
                const neckDirections = [
                  { label: '前に倒す', icon: 'arrow-down' as const },
                  { label: '後ろに反らす', icon: 'arrow-up' as const },
                  { label: '右に傾ける', icon: 'arrow-forward' as const },
                  { label: '左に傾ける', icon: 'arrow-back' as const },
                  { label: '右に捩じる', icon: 'arrow-redo' as const },
                  { label: '左に捩じる', icon: 'arrow-undo' as const },
                ];
                const neckAnswer = questionnaireAnswers['individualDiagnosis.neck'];
                const selectedNeckDirections = questionnaireAnswers['individualDiagnosis.neck.directions']?.split('|') ?? [];
                const trunkDirections = ['前に倒す（前屈）', '後ろに反らす（後屈）', '両方'];
                const trunkAnswer = questionnaireAnswers['individualDiagnosis.trunk'];
                const armLevels = ['お腹の高さまで', '胸・肩の高さまで', '目の高さまで', '耳の高さまで', '頭上まで完全に上げられる'];
                const armLevel = questionnaireAnswers['individualDiagnosis.armRaise'];
                const armPain = questionnaireAnswers['individualDiagnosis.armRaise.pain'];
                const lungeAnswers = ['突っ張り感なし', '少し突っ張る', '強く突っ張る', '痛みがある', '動作が難しい'];
                const lungeAnswer = questionnaireAnswers['individualDiagnosis.lunge'];
                const visibleSections = [
                  context.hasNeckMobilityQuestions && 'neck',
                  context.hasTrunkMobilityQuestions && 'trunk',
                  context.hasArmRaiseQuestions && 'arm',
                  context.hasWallGapQuestion && 'wall',
                  context.hasLungeQuestion && 'lunge',
                ].filter(Boolean);
                const sectionNumber = (section: string) => visibleSections.indexOf(section) + 1;
                return <View style={styles.fieldList}>
                  {!context.hasQuestions ? <Text style={styles.checklistQuestion}>選択された痛み・悩みの部位に応じた追加質問はありません。</Text> : null}
                  {context.hasNeckMobilityQuestions ? <View style={styles.fieldBlock}>
                    <Text style={styles.individualSectionTitle}>{sectionNumber('neck')}. 首を動かすことができますか？</Text>
                    <View style={styles.answerList}>
                      {movementAnswers.map((option) => {
                        const isSelected = neckAnswer === option;
                        return <Pressable key={option} accessibilityRole="button" accessibilityState={{ selected: isSelected }} onPress={() => setNeckMobilityAnswer(option)} style={[styles.answerButton, isSelected && styles.answerButtonSelected]}>
                          <Text style={[styles.answerButtonText, isSelected && styles.answerButtonTextSelected]}>{option}</Text>
                        </Pressable>;
                      })}
                    </View>
                    {neckAnswer && neckAnswer !== '問題なく動かせる' ? <View style={styles.additionalConcernBlock}>
                      <Text style={styles.questionnaireMeasurementLabel}>該当する方向を選択してください（複数選択可）。</Text>
                      <View style={styles.neckDirectionGrid}>
                        {neckDirections.map((direction) => {
                          const isSelected = selectedNeckDirections.includes(direction.label);
                          return <Pressable key={direction.label} accessibilityRole="checkbox" accessibilityState={{ checked: isSelected }} onPress={() => toggleQuestionnaireList('individualDiagnosis.neck.directions', direction.label)} style={[styles.neckDirectionButton, isSelected && styles.neckDirectionButtonSelected]}>
                            <Ionicons color={isSelected ? '#FFFFFF' : colors.mainText} name={direction.icon} size={26} />
                            <Text style={[styles.neckDirectionText, isSelected && styles.neckDirectionTextSelected]}>{direction.label}</Text>
                          </Pressable>;
                        })}
                      </View>
                    </View> : null}
                  </View> : null}
                  {context.hasTrunkMobilityQuestions ? <View style={styles.fieldBlock}>
                    <Text style={styles.individualSectionTitle}>{sectionNumber('trunk')}. 立った状態で、身体を前後に動かすことができますか？</Text>
                    <View style={styles.answerList}>
                      {movementAnswers.map((option) => {
                        const isSelected = trunkAnswer === option;
                        return <Pressable key={option} accessibilityRole="button" accessibilityState={{ selected: isSelected }} onPress={() => setTrunkMobilityAnswer(option)} style={[styles.answerButton, isSelected && styles.answerButtonSelected]}>
                          <Text style={[styles.answerButtonText, isSelected && styles.answerButtonTextSelected]}>{option}</Text>
                        </Pressable>;
                      })}
                    </View>
                    {trunkAnswer === '動かしにくい' ? <View style={styles.additionalConcernBlock}>
                      <Text style={styles.questionnaireMeasurementLabel}>動かしにくい方向を選択してください。</Text>
                      {renderDiagnosisChoices('individualDiagnosis.trunk.difficultyDirection', trunkDirections)}
                    </View> : null}
                    {trunkAnswer === '痛みがある' ? <View style={styles.additionalConcernBlock}>
                      <Text style={styles.questionnaireMeasurementLabel}>痛みがある方向を選択してください。</Text>
                      {renderDiagnosisChoices('individualDiagnosis.trunk.painDirection', trunkDirections)}
                    </View> : null}
                  </View> : null}
                  {context.hasArmRaiseQuestions ? <View style={styles.fieldBlock}>
                    <Text style={styles.individualSectionTitle}>{sectionNumber('arm')}. 立った状態で、腕をどこまで上げることができますか？</Text>
                    <View style={styles.answerList}>
                      {armLevels.map((level) => {
                        const isSelected = armLevel === level;
                        return <Pressable key={level} accessibilityRole="button" accessibilityState={{ selected: isSelected }} onPress={() => setArmRaiseAnswer(level)} style={[styles.answerButton, isSelected && styles.answerButtonSelected]}>
                          <Text style={[styles.answerButtonText, isSelected && styles.answerButtonTextSelected]}>{level}</Text>
                        </Pressable>;
                      })}
                    </View>
                    {armLevel ? <View style={styles.additionalConcernBlock}>
                      <Text style={styles.questionnaireMeasurementLabel}>動作中に痛みはありますか？</Text>
                      {renderDiagnosisChoices('individualDiagnosis.armRaise.pain', ['はい', 'いいえ'])}
                      {armPain === 'はい' ? <>
                        <Text style={[styles.questionnaireMeasurementLabel, styles.painSectionSpacing]}>痛みのある腕を選択してください。</Text>
                        {renderDiagnosisChoices('individualDiagnosis.armRaise.side', ['左腕', '右腕'], true)}
                      </> : null}
                    </View> : null}
                  </View> : null}
                  {context.hasWallGapQuestion ? <View style={styles.fieldBlock}>
                    <Text style={styles.individualSectionTitle}>{sectionNumber('wall')}. 壁に背中をつけて立ったとき、腰と壁の間にどのくらい隙間がありますか？</Text>
                    {renderDiagnosisChoices('individualDiagnosis.wallGap', ['隙間がほとんどない', '手のひら1枚程度', '拳1個程度', '分からない'])}
                  </View> : null}
                  {context.hasLungeQuestion ? <View style={styles.fieldBlock}>
                    <Text style={styles.individualSectionTitle}>{sectionNumber('lunge')}. ランジ姿勢をしたとき、後ろ脚側の股関節前面・足首に突っ張り感はありますか？</Text>
                    <View style={styles.answerList}>
                      {lungeAnswers.map((option) => {
                        const isSelected = lungeAnswer === option;
                        return <Pressable key={option} accessibilityRole="button" accessibilityState={{ selected: isSelected }} onPress={() => setLungeAnswer(option)} style={[styles.answerButton, isSelected && styles.answerButtonSelected]}>
                          <Text style={[styles.answerButtonText, isSelected && styles.answerButtonTextSelected]}>{option}</Text>
                        </Pressable>;
                      })}
                    </View>
                    {lungeAnswer === '少し突っ張る' || lungeAnswer === '強く突っ張る' || lungeAnswer === '痛みがある' ? <View style={styles.additionalConcernBlock}>
                      <Text style={styles.questionnaireMeasurementLabel}>該当する脚を選択してください。</Text>
                      {renderDiagnosisChoices('individualDiagnosis.lunge.side', ['左脚', '右脚'], true)}
                    </View> : null}
                  </View> : null}
                  {diagnosisResult ? <View style={[
                    styles.diagnosisResultCard,
                    diagnosisResult.safetyClass === 'C' && styles.diagnosisResultCardC,
                    diagnosisResult.safetyClass === 'B' && styles.diagnosisResultCardB,
                  ]}>
                    <Text style={styles.diagnosisResultTitle}>個別判定結果</Text>
                    <View style={styles.diagnosisResultRow}>
                      <Text style={styles.diagnosisResultLabel}>安全性判定</Text>
                      <Text style={[
                        styles.diagnosisResultBadge,
                        diagnosisResult.safetyClass === 'C' && styles.diagnosisResultBadgeC,
                        diagnosisResult.safetyClass === 'B' && styles.diagnosisResultBadgeB,
                      ]}>{diagnosisResult.safetyClass}</Text>
                    </View>
                    <Text style={styles.diagnosisResultDescription}>
                      {diagnosisResult.safetyClass === 'A' ? 'A：通常利用' : diagnosisResult.safetyClass === 'B' ? 'B：条件利用' : 'C：利用保留'}
                    </Text>
                    <View style={styles.diagnosisResultDivider} />
                    <Text style={styles.diagnosisResultLabel}>運動負荷量</Text>
                    <Text style={styles.diagnosisLoadText}>
                      {loadDescriptions[diagnosisResult.exerciseLoadLevel]}（5段階中{diagnosisResult.exerciseLoadLevel}）
                    </Text>
                    <Text style={styles.diagnosisResultDescription}>
                      判定は目安です。痛み・息切れ・めまいがある場合は運動を中止し、必要に応じて医療機関へ相談してください。
                    </Text>
                  </View> : null}
                </View>;
              })() : null}

              {selectedQuestionnaireItem.kind === 'checklist' ? <View style={styles.checklist}>
                {selectedQuestionnaireItem.questions.map((question, index) => {
                  const questionKey = `${selectedQuestionnaireItem.id}.${index}`;
                  if (questionKey === sitUpQuestionKey && hideSitUpQuestion) return null;
                  return <View key={questionKey} style={styles.checklistRow}>
                    <Text style={styles.checklistQuestion}>{question}</Text>
                    <View style={styles.checklistAnswerRow}>
                      {['はい', 'いいえ'].map((option) => <Pressable key={option} accessibilityRole="button" onPress={() => setQuestionnaireAnswer(questionKey, option)} style={[styles.checklistOptionButton, questionnaireAnswers[questionKey] === option && styles.answerButtonSelected]}>
                        <Text style={[styles.answerButtonText, questionnaireAnswers[questionKey] === option && styles.answerButtonTextSelected]}>{option}</Text>
                      </Pressable>)}
                    </View>
                    {questionKey === sitUpQuestionKey && questionnaireAnswers[questionKey] === 'はい' ? <View style={styles.additionalConcernBlock}>
                      <Text style={styles.questionnaireMeasurementLabel}>上体をどこまで起こすことができますか？</Text>
                      {renderDiagnosisChoices(sitUpLevelKey, [
                        '1. 頭部のみを持ち上げられる',
                        '2. 肩甲骨が床から離れる程度まで起こせる',
                        '3. 上体を完全に起こすことができる',
                      ])}
                    </View> : null}
                  </View>;
                })}
              </View> : null}
            </View>
            {selectedQuestionnaireItem.kind === 'checklist' && selectedQuestionnaireItem.photos ? <>
              <View style={styles.photoCaptureBlock}>
                <Text style={styles.photoCaptureTitle}>写真撮影</Text>
                <Pressable accessibilityRole="button" accessibilityState={{ expanded: isPosturePhotoCaptureOpen }} onPress={() => setIsPosturePhotoCaptureOpen((current) => !current)} style={styles.photoCaptureEntryButton}>
                  <Ionicons color={colors.mainText} name="camera-outline" size={20} />
                  <Text style={styles.photoCaptureButtonText}>{isPosturePhotoCaptureOpen ? '撮影操作を閉じる' : '撮影・写真を選択'}</Text>
                  <Ionicons color={colors.subText} name={isPosturePhotoCaptureOpen ? 'chevron-up' : 'chevron-down'} size={18} />
                </Pressable>
                <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: questionnaireAnswers[`${selectedQuestionnaireItem.id}.photosLater`] === 'true' }} onPress={() => setQuestionnaireAnswer(`${selectedQuestionnaireItem.id}.photosLater`, 'true')} style={styles.photoLaterButton}>
                  <Ionicons color={colors.main} name={questionnaireAnswers[`${selectedQuestionnaireItem.id}.photosLater`] === 'true' ? 'checkbox' : 'square-outline'} size={21} />
                  <Text style={styles.photoLaterButtonText}>写真撮影は後で実施する</Text>
                </Pressable>
                {isPosturePhotoCaptureOpen ? <>
                  <View style={styles.photoAngleRow}>
                    {selectedQuestionnaireItem.photos.map((photo) => <Pressable key={photo.id} accessibilityRole="button" accessibilityState={{ selected: selectedPosturePhotoId === photo.id }} onPress={() => setSelectedPosturePhotoId(photo.id)} style={[styles.photoAngleButton, selectedPosturePhotoId === photo.id && styles.photoAngleButtonSelected]}>
                      <Text style={[styles.photoAngleButtonText, selectedPosturePhotoId === photo.id && styles.photoAngleButtonTextSelected]}>{photo.label.replace('を撮影してください', '')}</Text>
                    </Pressable>)}
                  </View>
                  <View style={styles.photoCaptureButtonRow}>
                    <Pressable accessibilityRole="button" onPress={() => takePosturePhoto(selectedQuestionnaireItem.id, selectedPosturePhotoId)} style={[styles.photoCaptureButton, styles.photoCaptureButtonHalf]}>
                      <Ionicons color={colors.mainText} name="camera-outline" size={20} />
                      <Text style={styles.photoCaptureButtonText}>カメラで撮影</Text>
                    </Pressable>
                    <Pressable accessibilityRole="button" onPress={() => pickPosturePhoto(selectedQuestionnaireItem.id, selectedPosturePhotoId)} style={[styles.photoCaptureButton, styles.photoCaptureButtonHalf]}>
                      <Ionicons color={colors.mainText} name="images-outline" size={20} />
                      <Text style={styles.photoCaptureButtonText}>写真ライブラリから選択</Text>
                    </Pressable>
                  </View>
                  {(() => {
                    const selectedPhoto = selectedQuestionnaireItem.photos.find((photo) => photo.id === selectedPosturePhotoId);
                    const photoUri = questionnaireAnswers[`${selectedQuestionnaireItem.id}.${selectedPosturePhotoId}`];
                    return photoUri && selectedPhoto ? <Image accessibilityLabel={selectedPhoto.label} source={{ uri: photoUri }} style={styles.posturePhoto} /> : null;
                  })()}
                </> : null}
              </View>
            </> : null}
            {message ? <Text style={styles.questionnaireMessage}>{`※${message}`}</Text> : null}
            {isQuestionnaireItemAnswered(selectedQuestionnaireItem)
              && (selectedQuestionnaireItem.id !== 'goal' || questionnaireItems.every(isQuestionnaireItemAnswered)) ? <Pressable
                accessibilityRole="button"
                onPress={() => {
                  if (selectedQuestionnaireItem.id === individualDiagnosisPageId) {
                    setScreen('exercisePlan');
                    return;
                  }
                  goToNextQuestionnaireItem();
                }}
                style={({ pressed }) => [styles.loginButton, styles.questionnaireNextButton, pressed && styles.pressed]}
              >
                <Text style={styles.loginButtonText}>次へ</Text>
              </Pressable> : null}
          </> : <View style={styles.questionnaireCategoryList}>{questionnaireItems.map((item, index) => {
            const isAnswered = isQuestionnaireItemAnswered(item);
            return <Pressable key={item.id} accessibilityRole="button" onPress={() => setSelectedQuestionnaireItemId(item.id)} style={[styles.questionnaireCategoryButton, isAnswered && styles.questionnaireCategoryButtonAnswered]}>
              <Text style={[styles.questionnaireNumber, isAnswered && styles.questionnaireNumberAnswered]}>{String(index + 1).padStart(2, '0')}</Text>
              <Text style={styles.questionnaireItemTitle}>{item.title}</Text>
              {isAnswered ? <Text style={styles.answeredLabel}>回答済み</Text> : <Ionicons color={colors.subText} name="chevron-forward" size={20} />}
            </Pressable>;
          })}</View>}
          {!selectedQuestionnaireItem && questionnaireItems.every(isQuestionnaireItemAnswered) ? <Pressable accessibilityRole="button" onPress={() => setSelectedQuestionnaireItemId(individualDiagnosisPageId)} style={({ pressed }) => [styles.loginButton, styles.questionnaireNextButton, pressed && styles.pressed]}>
            <Text style={styles.loginButtonText}>個別診断へ</Text>
          </Pressable> : null}
        </ScrollView> : screen === 'exercisePlan' ? (() => {
          const result = getSafetyAndExerciseLoad();
          const exercisePlan = getExercisePlan();
          return <ScrollView contentContainerStyle={styles.exercisePlanContent}>
            <Pressable accessibilityRole="button" onPress={() => { setScreen('questionnaire'); setSelectedQuestionnaireItemId(individualDiagnosisPageId); }} style={styles.questionnaireBackButton}>
              <Ionicons color={colors.mainText} name="chevron-back" size={18} />
              <Text style={styles.questionnaireBackButtonText}>個別診断に戻る</Text>
            </Pressable>
            <Text style={styles.exercisePlanEyebrow}>MYREHA / EXERCISE PLAN</Text>
            <Text style={styles.exercisePlanTitle}>あなたに合わせた運動プランを提案します</Text>
            <View style={[
              styles.exercisePlanResult,
              result.safetyClass === 'C' && styles.diagnosisResultCardC,
              result.safetyClass === 'B' && styles.diagnosisResultCardB,
            ]}>
              <Text style={styles.exercisePlanResultText}>
                安全性判定 {result.safetyClass}　運動負荷量 レベル{result.exerciseLoadLevel}
              </Text>
            </View>
            {exercisePlan.map((menu, index) => <View key={menu.title} style={styles.exerciseCard}>
              <View style={styles.exerciseTopline}>
                <Text style={styles.exerciseIndex}>{String(index + 1).padStart(2, '0')}</Text>
                <Text style={styles.category}>{menu.category}</Text>
              </View>
              <Text style={styles.exerciseTitle}>{menu.title}</Text>
              <Text style={styles.exerciseDetail}>{menu.detail}</Text>
              <View style={styles.exerciseFooter}>
                <Text style={styles.duration}>{menu.duration}</Text>
              </View>
            </View>)}
            {result.safetyClass !== 'C' ? <Text style={styles.exercisePlanNotice}>
              痛み、息切れ、めまい、胸の不快感が出た場合は直ちに中止してください。
            </Text> : null}
          </ScrollView>;
        })() : screen === 'login' ? <View style={[styles.content, styles.loginContent]}>
          <View style={styles.brandBlock}>
            <View accessible accessibilityLabel="歩く女性のイラスト" style={styles.illustration}>
              <View style={styles.illustrationSun} />
              <View style={styles.illustrationGround} />
              <View style={styles.personHead} />
              <View style={styles.personHair} />
              <View style={styles.personBody} />
              <View style={styles.personArmLeft} />
              <View style={styles.personArmRight} />
              <View style={styles.personLegLeft} />
              <View style={styles.personLegRight} />
              <View style={styles.personShoeLeft} />
              <View style={styles.personShoeRight} />
            </View>
            <Text style={styles.brand}>MyReha</Text>
            <Text style={styles.tagline}>あなたらしい毎日に、リハビリを。</Text>
          </View>
          <View style={styles.form}>
            <Text style={styles.heading}>ログイン</Text>
            <Text style={styles.description}>登録したメールアドレスでログインしてください。</Text>
            <Text style={styles.label}>メールアドレス</Text>
            <TextInput autoCapitalize="none" autoComplete="email" keyboardType="email-address" onChangeText={setEmail} placeholder="example@email.com" placeholderTextColor="#9AA29A" style={styles.input} value={email} />
            <Text style={styles.label}>パスワード</Text>
            <View style={styles.passwordInputWrapper}>
              <TextInput autoCapitalize="none" autoComplete="password" onChangeText={setPassword} placeholder="パスワードを入力" placeholderTextColor="#9AA29A" secureTextEntry={!isLoginPasswordVisible} style={[styles.input, styles.passwordInput]} value={password} />
              <Pressable accessibilityLabel={isLoginPasswordVisible ? 'パスワードを隠す' : 'パスワードを表示'} accessibilityRole="button" hitSlop={10} onPress={() => setIsLoginPasswordVisible((current) => !current)} style={styles.passwordVisibilityButton}>
                <Ionicons color="#9AA29A" name={isLoginPasswordVisible ? 'eye-off-outline' : 'eye-outline'} size={22} />
              </Pressable>
            </View>
            {message ? <Text style={styles.message}>{message}</Text> : null}
            <Pressable accessibilityRole="button" onPress={handleLogin} style={({ pressed }) => [styles.loginButton, pressed && styles.pressed]}><Text style={styles.loginButtonText}>ログイン</Text></Pressable>
            <Pressable accessibilityRole="button" onPress={() => { setMessage(''); setScreen('signUp'); }} style={({ pressed }) => [styles.signUpButton, pressed && styles.pressed]}><Text style={styles.signUpButtonText}>新規登録</Text></Pressable>
          </View>
        </View> : <ScrollView contentContainerStyle={styles.signUpContent} keyboardShouldPersistTaps="handled">
          <View style={styles.signUpHeader}>
            <Pressable accessibilityRole="button" onPress={() => { setMessage(''); setScreen('login'); }}><Text style={styles.backLink}>ログインへ戻る</Text></Pressable>
            <Text style={styles.signUpBrand}>MyReha</Text>
          </View>
          <Text style={styles.heading}>新規登録</Text>
          <Text style={styles.description}>プロフィールを入力してください。</Text>
          <Text style={styles.label}>氏名</Text>
          <View style={styles.nameRow}>
            <TextInput autoComplete="family-name" onChangeText={(value) => updateRegistration('lastName', value)} placeholder="姓" placeholderTextColor="#9AA29A" style={[styles.input, styles.nameInput]} value={registration.lastName} />
            <TextInput autoComplete="given-name" onChangeText={(value) => updateRegistration('firstName', value)} placeholder="名" placeholderTextColor="#9AA29A" style={[styles.input, styles.nameInput]} value={registration.firstName} />
          </View>
          <Text style={styles.label}>氏名（カタカナ）</Text>
          <View style={styles.nameRow}>
            <TextInput onChangeText={(value) => updateRegistration('lastNameKana', value)} placeholder="セイ" placeholderTextColor="#9AA29A" style={[styles.input, styles.nameInput]} value={registration.lastNameKana} />
            <TextInput onChangeText={(value) => updateRegistration('firstNameKana', value)} placeholder="メイ" placeholderTextColor="#9AA29A" style={[styles.input, styles.nameInput]} value={registration.firstNameKana} />
          </View>
          <Text style={styles.label}>メールアドレス</Text>
          <TextInput autoCapitalize="none" autoComplete="email" keyboardType="email-address" onChangeText={(value) => updateRegistration('email', value)} placeholder="example@email.com" placeholderTextColor={colors.subText} style={styles.input} value={registration.email} />
          <Text style={styles.label}>メールアドレス（再度）</Text>
          <TextInput autoCapitalize="none" keyboardType="email-address" onChangeText={(value) => updateRegistration('emailConfirmation', value)} placeholder="example@email.com" placeholderTextColor={colors.subText} style={styles.input} value={registration.emailConfirmation} />
          <Text style={styles.label}>パスワード</Text>
          <Text style={styles.passwordHint}>パスワードは英大文字・英小文字・数字をそれぞれ含む8文字以上で入力してください。</Text>
          <View style={styles.passwordInputWrapper}>
            <TextInput autoCapitalize="none" autoComplete="new-password" onChangeText={(value) => updateRegistration('password', value)} placeholder="パスワードを入力" placeholderTextColor={colors.subText} secureTextEntry={!isPasswordVisible} style={[styles.input, styles.passwordInput]} value={registration.password} />
            <Pressable accessibilityLabel={isPasswordVisible ? 'パスワードを隠す' : 'パスワードを表示'} accessibilityRole="button" hitSlop={10} onPress={() => setIsPasswordVisible((current) => !current)} style={styles.passwordVisibilityButton}>
              <Ionicons color={colors.subText} name={isPasswordVisible ? 'eye-off-outline' : 'eye-outline'} size={22} />
            </Pressable>
          </View>
          <Text style={styles.label}>パスワード（再度）</Text>
          <View style={styles.passwordInputWrapper}>
            <TextInput autoCapitalize="none" onChangeText={(value) => updateRegistration('passwordConfirmation', value)} placeholder="パスワードを再入力" placeholderTextColor={colors.subText} secureTextEntry={!isPasswordConfirmationVisible} style={[styles.input, styles.passwordInput]} value={registration.passwordConfirmation} />
            <Pressable accessibilityLabel={isPasswordConfirmationVisible ? '確認用パスワードを隠す' : '確認用パスワードを表示'} accessibilityRole="button" hitSlop={10} onPress={() => setIsPasswordConfirmationVisible((current) => !current)} style={styles.passwordVisibilityButton}>
              <Ionicons color={colors.subText} name={isPasswordConfirmationVisible ? 'eye-off-outline' : 'eye-outline'} size={22} />
            </Pressable>
          </View>
          <Text style={styles.label}>性別</Text>
          <View style={styles.genderRow}>{['女性', '男性', '回答しない'].map((option) => <Pressable key={option} accessibilityRole="button" accessibilityState={{ selected: gender === option }} onPress={() => setGender((current) => current === option ? '' : option)} style={[styles.genderButton, gender === option && styles.genderButtonSelected]}><Text style={[styles.genderButtonText, gender === option && styles.genderButtonTextSelected]}>{option}</Text></Pressable>)}</View>
          <Text style={styles.label}>生年月日</Text>
          <View style={styles.birthDateRow}>
            {(['birthYear', 'birthMonth', 'birthDay'] as const).map((field) => <Pressable accessibilityLabel={`${datePickerLabels[field]}を選択`} accessibilityRole="button" key={field} onPress={() => setActiveDateField(field)} style={styles.datePickerContainer}>
              <Text style={[styles.datePickerText, !registration[field] && styles.datePickerPlaceholder]}>{registration[field] ? `${registration[field]}${datePickerLabels[field]}` : datePickerLabels[field]}</Text>
            </Pressable>)}
          </View>
          <Modal animationType="slide" onRequestClose={() => setActiveDateField(null)} transparent visible={activeDateField !== null}>
            <View style={styles.datePickerModalBackdrop}>
              <Pressable accessibilityRole="button" accessibilityLabel="閉じる" onPress={() => setActiveDateField(null)} style={styles.datePickerModalDismiss} />
              <View style={styles.datePickerModalContent}>
                <Text style={styles.datePickerModalTitle}>{activeDateField ? `${datePickerLabels[activeDateField]}を選択` : '生年月日を選択'}</Text>
                <ScrollView style={styles.datePickerOptionList}>
                  {activeDateField ? datePickerOptions[activeDateField].map((value) => <Pressable accessibilityRole="button" key={value} onPress={() => { updateRegistration(activeDateField, value); setActiveDateField(null); }} style={styles.datePickerOption}>
                    <Text style={[styles.datePickerOptionText, registration[activeDateField] === value && styles.datePickerOptionTextSelected]}>{value}{datePickerLabels[activeDateField]}</Text>
                  </Pressable>) : null}
                </ScrollView>
              </View>
            </View>
          </Modal>
          {message ? <Text style={styles.message}>{message}</Text> : null}
          <Pressable accessibilityRole="button" onPress={handleRegistration} style={({ pressed }) => [styles.loginButton, pressed && styles.pressed]}><Text style={styles.loginButtonText}>登録する</Text></Pressable>
        </ScrollView>}
      </KeyboardAvoidingView>}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#F7F5F0' }, content: { padding: 24, paddingBottom: 48 }, header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 26 }, eyebrow: { color: '#7A8378', fontSize: 11, fontWeight: '700', letterSpacing: 1.6 }, title: { color: '#21332C', fontSize: 32, fontWeight: '700', marginTop: 5 }, dateBadge: { backgroundColor: '#D8E4D6', width: 58, height: 58, borderRadius: 29, alignItems: 'center', justifyContent: 'center' }, dateNumber: { color: '#21332C', fontSize: 20, fontWeight: '700' }, dateLabel: { color: '#607060', fontSize: 9, fontWeight: '700', letterSpacing: 1 }, progressPanel: { backgroundColor: '#21332C', borderRadius: 18, padding: 22, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 30 }, progressCopy: { flex: 1 }, progressLabel: { color: '#B8C8B9', fontSize: 10, fontWeight: '700', letterSpacing: 1.3 }, progressTitle: { color: '#FFFDF8', fontSize: 23, fontWeight: '700', marginTop: 10 }, progressDescription: { color: '#D0D8CE', fontSize: 13, marginTop: 8 }, progressCircle: { width: 76, height: 76, borderRadius: 38, borderWidth: 5, borderColor: '#D6A76C', alignItems: 'center', justifyContent: 'center', marginLeft: 12 }, progressValue: { color: '#FFFDF8', fontSize: 19, fontWeight: '700' }, progressUnit: { color: '#D0D8CE', fontSize: 10, marginTop: 2 }, sectionTitle: { color: '#21332C', fontSize: 20, fontWeight: '700', marginBottom: 14 }, exerciseCard: { backgroundColor: '#FFFDF8', borderRadius: 16, padding: 18, marginBottom: 14, borderWidth: 1, borderColor: '#E7E2D8' }, exerciseCardSelected: { borderColor: '#A3B89E' }, exerciseTopline: { flexDirection: 'row', alignItems: 'center' }, exerciseIndex: { color: '#D6A76C', fontSize: 14, fontWeight: '800', marginRight: 10 }, category: { color: '#7A8378', fontSize: 11, fontWeight: '700', letterSpacing: 0.5 }, completed: { color: '#56825D', fontSize: 11, fontWeight: '700', marginLeft: 'auto' }, exerciseTitle: { color: '#21332C', fontSize: 19, fontWeight: '700', marginTop: 12 }, exerciseDetail: { color: '#66716A', fontSize: 13, lineHeight: 20, marginTop: 7 }, exerciseFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 18 }, duration: { color: '#21332C', fontSize: 13, fontWeight: '700' }, actionButton: { backgroundColor: '#D8E4D6', borderRadius: 20, paddingHorizontal: 15, paddingVertical: 10 }, pressed: { opacity: 0.7 }, actionText: { color: '#35513B', fontSize: 12, fontWeight: '700' }, detailLink: { color: '#8A6B43', fontSize: 12, fontWeight: '700', marginTop: 16 }, checkinPanel: { backgroundColor: '#E9DED0', borderRadius: 16, padding: 20, marginTop: 16 }, sectionEyebrow: { color: '#8A6B43', fontSize: 10, fontWeight: '700', letterSpacing: 1.3 }, checkinTitle: { color: '#3A332A', fontSize: 19, fontWeight: '700', marginTop: 9 }, checkinDescription: { color: '#71675A', fontSize: 12, lineHeight: 18, marginTop: 7 }, painRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 18 }, painButton: { width: 37, height: 37, borderRadius: 19, backgroundColor: '#F7F1EA', alignItems: 'center', justifyContent: 'center' }, painButtonSelected: { backgroundColor: '#3A332A' }, painText: { color: '#71675A', fontSize: 12, fontWeight: '700' }, painTextSelected: { color: '#FFFDF8' }, scaleLabel: { color: '#8B8174', fontSize: 9, marginTop: 8 },
  keyboardAvoidingView: { flex: 1 },
  safetyBlockedContainer: { flex: 1 },
  safetyBlockedContent: { alignItems: 'center', padding: 24, paddingBottom: 48 },
  safetyBlockedCard: { alignItems: 'center', backgroundColor: '#FFFDF8', borderColor: '#E5CACA', borderRadius: 16, borderWidth: 1, maxWidth: 520, paddingHorizontal: 24, paddingVertical: 32, width: '100%' },
  safetyBlockedTitle: { color: '#21332C', fontSize: 24, fontWeight: '700', marginTop: 12 },
  safetyBlockedText: { color: '#C0392B', fontSize: 18, fontWeight: '700', lineHeight: 28, marginTop: 16, textAlign: 'center' },
  safetyReturnButton: { alignItems: 'center', backgroundColor: '#78B7C5', borderRadius: 8, marginTop: 24, maxWidth: 520, paddingHorizontal: 24, paddingVertical: 14, width: '100%' },
  safetyReturnButtonText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  safetyNotice: { backgroundColor: '#FFF8E8', borderColor: '#E8D7A5', borderRadius: 8, borderWidth: 1, marginBottom: 16, padding: 14 },
  safetyNoticeText: { color: '#6D6247', fontSize: 13, lineHeight: 20 },
  hypertensionQuestionSpacing: { marginTop: 18 },
  hypertensionBloodPressureRow: { flexDirection: 'row', gap: 10 },
  hypertensionBloodPressureField: { flex: 1 },
  hypertensionBloodPressureLabel: { color: colors.mainText, fontSize: 12, fontWeight: '700', marginBottom: 6 },
  hypertensionBloodPressureInput: { backgroundColor: '#FFFFFF', borderColor: colors.sub, borderRadius: 8, borderWidth: 1, color: colors.mainText, fontSize: 16, height: 48, paddingHorizontal: 12 },
  hypertensionBloodPressureUnit: { color: colors.subText, fontSize: 11, marginTop: 5 },
  loginContent: { flex: 1 },
  signUpContent: { padding: 24, paddingBottom: 48 },
  signUpHeader: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 34 },
  backLink: { color: colors.mainText, fontSize: 14, fontWeight: '700' },
  signUpBrand: { color: colors.mainText, fontSize: 22, fontWeight: '700' },
  brandBlock: { alignItems: 'center', marginTop: 26 },
  illustration: { height: 132, position: 'relative', width: 190 },
  illustrationSun: { backgroundColor: '#EFD9A9', borderRadius: 24, height: 48, position: 'absolute', right: 24, top: 7, width: 48 },
  illustrationGround: { backgroundColor: '#BED6BE', borderRadius: 18, bottom: 8, height: 13, position: 'absolute', width: 174 },
  personHead: { backgroundColor: '#E4A37F', borderRadius: 17, height: 34, left: 82, position: 'absolute', top: 13, width: 34, zIndex: 3 },
  personHair: { backgroundColor: '#4E3935', borderRadius: 18, height: 39, left: 78, position: 'absolute', top: 8, width: 39, zIndex: 2 },
  personBody: { backgroundColor: '#557C68', borderRadius: 14, height: 49, left: 78, position: 'absolute', top: 44, transform: [{ rotate: '4deg' }], width: 42, zIndex: 2 },
  personArmLeft: { backgroundColor: '#E4A37F', borderRadius: 8, height: 48, left: 70, position: 'absolute', top: 49, transform: [{ rotate: '36deg' }], width: 13, zIndex: 1 },
  personArmRight: { backgroundColor: '#E4A37F', borderRadius: 8, height: 49, left: 119, position: 'absolute', top: 45, transform: [{ rotate: '-38deg' }], width: 13, zIndex: 1 },
  personLegLeft: { backgroundColor: '#D98571', borderRadius: 10, height: 69, left: 79, position: 'absolute', top: 84, transform: [{ rotate: '27deg' }], width: 20, zIndex: 1 },
  personLegRight: { backgroundColor: '#D98571', borderRadius: 10, height: 68, left: 101, position: 'absolute', top: 82, transform: [{ rotate: '-27deg' }], width: 20, zIndex: 1 },
  personShoeLeft: { backgroundColor: '#355B3A', borderRadius: 7, height: 13, left: 111, position: 'absolute', top: 121, transform: [{ rotate: '8deg' }], width: 27, zIndex: 2 },
  personShoeRight: { backgroundColor: '#355B3A', borderRadius: 7, height: 13, left: 69, position: 'absolute', top: 118, transform: [{ rotate: '-8deg' }], width: 27, zIndex: 2 },
  brand: { color: colors.mainText, fontSize: 34, fontWeight: '700', letterSpacing: 0, marginTop: 16 },
  tagline: { color: colors.subText, fontSize: 14, marginTop: 8 },
  form: { marginBottom: 22, marginTop: 'auto' },
  heading: { color: colors.mainText, fontSize: 24, fontWeight: '700', letterSpacing: 0 },
  description: { color: colors.subText, fontSize: 13, lineHeight: 20, marginBottom: 27, marginTop: 8 },
  label: { color: colors.mainText, fontSize: 13, fontWeight: '700', marginBottom: 8 },
  input: { backgroundColor: '#FFFFFF', borderColor: colors.sub, borderRadius: 8, borderWidth: 1, color: colors.mainText, fontSize: 16, height: 52, marginBottom: 20, paddingHorizontal: 15 },
  nameRow: { flexDirection: 'row', gap: 10 },
  nameInput: { flex: 1 },
  passwordHint: { color: colors.subText, fontSize: 12, lineHeight: 18, marginBottom: 8, marginTop: -2 },
  passwordInputWrapper: { position: 'relative' },
  passwordInput: { paddingRight: 50 },
  passwordVisibilityButton: { alignItems: 'center', height: 52, justifyContent: 'center', position: 'absolute', right: 0, top: 0, width: 50 },
  birthDateRow: { flexDirection: 'row', gap: 8, marginBottom: 20 },
  datePickerContainer: { alignItems: 'center', backgroundColor: '#FFFFFF', borderColor: colors.sub, borderRadius: 8, borderWidth: 1, flex: 1, height: 52, justifyContent: 'center' },
  datePickerText: { color: colors.mainText, fontSize: 16, fontWeight: '600' },
  datePickerPlaceholder: { color: colors.subText, fontWeight: '400' },
  datePickerModalBackdrop: { backgroundColor: 'rgba(43, 58, 66, 0.35)', flex: 1, justifyContent: 'flex-end' },
  datePickerModalDismiss: { flex: 1 },
  datePickerModalContent: { backgroundColor: '#FFFFFF', borderTopLeftRadius: 16, borderTopRightRadius: 16, maxHeight: '72%', padding: 24 },
  datePickerModalTitle: { color: colors.mainText, fontSize: 18, fontWeight: '700', marginBottom: 12 },
  datePickerOptionList: { flexGrow: 0 },
  datePickerOption: { borderBottomColor: colors.sub, borderBottomWidth: 1, minHeight: 48, justifyContent: 'center' },
  datePickerOptionText: { color: colors.mainText, fontSize: 16 },
  datePickerOptionTextSelected: { color: colors.main, fontWeight: '700' },
  genderRow: { flexDirection: 'row', gap: 8, marginBottom: 20 },
  genderButton: { alignItems: 'center', backgroundColor: '#FFFFFF', borderColor: colors.sub, borderRadius: 8, borderWidth: 1, flex: 1, height: 48, justifyContent: 'center' },
  genderButtonSelected: { backgroundColor: colors.sub, borderColor: colors.main },
  genderButtonText: { color: colors.subText, fontSize: 13, fontWeight: '700' },
  genderButtonTextSelected: { color: colors.mainText },
  measurementRow: { alignItems: 'center', flexDirection: 'row' },
  measurementInput: { flex: 1 },
  unit: { color: '#405044', fontSize: 14, fontWeight: '700', marginBottom: 20, marginLeft: 12, width: 25 },
  message: { color: '#C0392B', fontSize: 13, lineHeight: 19, marginBottom: 14, marginTop: -6 },
  questionnaireMessage: { color: '#C0392B', fontSize: 20, fontWeight: '700', lineHeight: 26, marginBottom: 14, marginTop: 16 },
  loginButton: { alignItems: 'center', backgroundColor: colors.main, borderRadius: 8, height: 52, justifyContent: 'center', marginTop: 4 },
  loginButtonText: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
  signUpButton: { alignItems: 'center', borderColor: colors.main, borderRadius: 8, borderWidth: 1, height: 52, justifyContent: 'center', marginTop: 12 },
  signUpButtonText: { color: colors.mainText, fontSize: 16, fontWeight: '700' },
  questionnaireContent: { padding: 24, paddingBottom: 48 },
  questionnaireHeader: { alignItems: 'flex-end', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 10 },
  questionnaireEyebrow: { color: colors.subText, fontSize: 11, fontWeight: '700', letterSpacing: 1.2, marginBottom: 8 },
  questionnaireTitle: { color: colors.mainText, fontSize: 24, fontWeight: '700', lineHeight: 32 },
  questionnaireCount: { color: colors.main, fontSize: 16, fontWeight: '700', marginBottom: 4 },
  questionnaireDescription: { color: colors.subText, fontSize: 13, lineHeight: 20, marginBottom: 24 },
  questionnaireCategoryList: { gap: 10 },
  questionnaireCategoryButton: { alignItems: 'center', backgroundColor: colors.sub, borderRadius: 8, flexDirection: 'row', minHeight: 64, paddingHorizontal: 16 },
  questionnaireCategoryButtonAnswered: { borderColor: colors.main, borderWidth: 2 },
  questionnaireBackButton: { alignItems: 'center', alignSelf: 'flex-start', flexDirection: 'row', marginBottom: 16 },
  questionnaireBackButtonText: { color: colors.mainText, fontSize: 13, fontWeight: '700', marginLeft: 2 },
  questionnaireNextButton: { marginTop: 20 },
  questionnaireCard: { backgroundColor: colors.sub, borderRadius: 8, marginBottom: 14, padding: 16 },
  questionnaireCardAnswered: { borderColor: colors.main, borderWidth: 2 },
  questionnaireCardHeader: { alignItems: 'center', flexDirection: 'row', marginBottom: 14 },
  questionnaireNumber: { color: colors.subText, fontSize: 13, fontWeight: '800', marginRight: 10 },
  questionnaireNumberAnswered: { color: colors.mainText },
  questionnaireItemTitle: { color: colors.mainText, flex: 1, fontSize: 17, fontWeight: '700' },
  answeredLabel: { color: colors.mainText, fontSize: 11, fontWeight: '700' },
  answerList: { gap: 8 },
  answerButton: { backgroundColor: '#FFFFFF', borderColor: colors.main, borderRadius: 7, borderWidth: 1, minHeight: 42, justifyContent: 'center', paddingHorizontal: 12 },
  answerButtonSelected: { backgroundColor: colors.main, borderColor: colors.main },
  answerButtonText: { color: colors.mainText, fontSize: 13, fontWeight: '600' },
  answerButtonTextSelected: { color: '#FFFFFF' },
  neckDirectionGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  neckDirectionButton: { alignItems: 'center', backgroundColor: '#FFFFFF', borderColor: colors.main, borderRadius: 8, borderWidth: 1, justifyContent: 'center', minHeight: 72, width: '31%' },
  neckDirectionButtonSelected: { backgroundColor: colors.main, borderColor: colors.main },
  neckDirectionText: { color: colors.mainText, fontSize: 11, fontWeight: '700', marginTop: 4, textAlign: 'center' },
  neckDirectionTextSelected: { color: '#FFFFFF' },
  fieldList: { gap: 16 },
  fieldBlock: { width: '100%' },
  painSectionSpacing: { marginTop: 16 },
  painPresenceRow: { marginBottom: 16 },
  painOnsetBlock: { marginTop: 16 },
  painOnsetUnitList: { marginTop: 8 },
  painScaleRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  painScaleButton: { alignItems: 'center', backgroundColor: '#FFFFFF', borderColor: colors.main, borderRadius: 7, borderWidth: 1, height: 42, justifyContent: 'center', width: 42 },
  painOnsetInput: { backgroundColor: '#FFFFFF', borderColor: colors.main, borderRadius: 7, borderWidth: 1, color: colors.mainText, flex: 1, fontSize: 14, height: 42, paddingHorizontal: 8 },
  checklist: { gap: 16 },
  checklistRow: { gap: 8 },
  checklistQuestion: { color: colors.mainText, fontSize: 14, fontWeight: '600', lineHeight: 20 },
  checklistAnswerRow: { flexDirection: 'row', gap: 8 },
  checklistOptionButton: { alignItems: 'center', backgroundColor: '#FFFFFF', borderColor: colors.main, borderRadius: 7, borderWidth: 1, flex: 1, height: 42, justifyContent: 'center' },
  photoCaptureBlock: { backgroundColor: '#E6F2F5', borderColor: colors.main, borderRadius: 8, borderWidth: 1, gap: 10, marginTop: 16, padding: 12 },
  photoCaptureTitle: { color: colors.mainText, fontSize: 16, fontWeight: '700' },
  photoCaptureEntryButton: { alignItems: 'center', backgroundColor: '#FFFFFF', borderColor: colors.main, borderRadius: 7, borderWidth: 1, flexDirection: 'row', gap: 8, justifyContent: 'center', minHeight: 46, paddingHorizontal: 12 },
  photoLaterButton: { alignItems: 'center', flexDirection: 'row', gap: 8, minHeight: 42, paddingHorizontal: 4 },
  photoLaterButtonText: { color: colors.mainText, fontSize: 13, fontWeight: '600' },
  photoAngleRow: { flexDirection: 'row', gap: 8 },
  photoAngleButton: { alignItems: 'center', backgroundColor: '#FFFFFF', borderColor: colors.main, borderRadius: 7, borderWidth: 1, flex: 1, justifyContent: 'center', minHeight: 42, paddingHorizontal: 6 },
  photoAngleButtonSelected: { backgroundColor: colors.main, borderColor: colors.main },
  photoAngleButtonText: { color: colors.mainText, fontSize: 12, fontWeight: '700' },
  photoAngleButtonTextSelected: { color: '#FFFFFF' },
  photoCaptureButton: { alignItems: 'center', backgroundColor: '#FFFFFF', borderColor: colors.main, borderRadius: 7, borderWidth: 1, flexDirection: 'row', gap: 8, justifyContent: 'center', minHeight: 42, paddingHorizontal: 12 },
  photoCaptureButtonRow: { flexDirection: 'row', gap: 8 },
  photoCaptureButtonHalf: { flex: 1 },
  photoCaptureButtonText: { color: colors.mainText, fontSize: 13, fontWeight: '700' },
  posturePhoto: { alignSelf: 'center', borderRadius: 7, height: 220, width: '100%' },
  questionnaireMeasurement: { alignSelf: 'stretch', flex: 1, width: '100%' },
  additionalConcernBlock: { alignSelf: 'stretch', backgroundColor: '#EAF4F0', borderColor: '#8FB9A4', borderRadius: 8, borderWidth: 1, marginBottom: 4, marginTop: 10, padding: 12, width: '100%' },
  painPartLabel: { color: colors.mainText, fontSize: 12, fontWeight: '700', lineHeight: 18, marginBottom: 8 },
  painPartInput: { alignSelf: 'stretch', backgroundColor: '#FFFFFF', borderColor: colors.main, borderRadius: 7, borderWidth: 1, color: colors.mainText, fontSize: 14, lineHeight: 20, minHeight: 64, paddingHorizontal: 10, paddingVertical: 10, width: '100%' },
  individualSectionTitle: { color: colors.mainText, fontSize: 14, fontWeight: '800', lineHeight: 21, marginBottom: 10 },
  diagnosisResultCard: { backgroundColor: '#EDF6EC', borderColor: '#8FB89A', borderRadius: 10, borderWidth: 1, marginTop: 8, padding: 16 },
  diagnosisResultCardB: { backgroundColor: '#FFF7E3', borderColor: '#D7B56A' },
  diagnosisResultCardC: { backgroundColor: '#FBEAEA', borderColor: '#D78B87' },
  diagnosisResultTitle: { color: colors.mainText, fontSize: 18, fontWeight: '800', marginBottom: 12 },
  diagnosisResultRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  diagnosisResultLabel: { color: colors.mainText, fontSize: 14, fontWeight: '800' },
  diagnosisResultBadge: { alignItems: 'center', backgroundColor: '#56825D', borderRadius: 18, color: '#FFFFFF', fontSize: 18, fontWeight: '800', height: 36, justifyContent: 'center', lineHeight: 36, textAlign: 'center', width: 36 },
  diagnosisResultBadgeB: { backgroundColor: '#A87528' },
  diagnosisResultBadgeC: { backgroundColor: '#C0392B' },
  diagnosisResultDescription: { color: colors.mainText, fontSize: 13, lineHeight: 20, marginTop: 8 },
  diagnosisResultDivider: { borderTopColor: 'rgba(43,58,66,0.12)', borderTopWidth: 1, marginVertical: 12 },
  diagnosisLoadText: { color: colors.mainText, fontSize: 16, fontWeight: '800', marginTop: 6 },
  exercisePlanContent: { padding: 24, paddingBottom: 48 },
  exercisePlanEyebrow: { color: colors.subText, fontSize: 11, fontWeight: '700', letterSpacing: 1.2, marginBottom: 8 },
  exercisePlanTitle: { color: colors.mainText, fontSize: 24, fontWeight: '800', lineHeight: 32, marginBottom: 16 },
  exercisePlanResult: { backgroundColor: '#EDF6EC', borderColor: '#8FB89A', borderRadius: 10, borderWidth: 1, marginBottom: 16, padding: 14 },
  exercisePlanResultText: { color: colors.mainText, fontSize: 15, fontWeight: '800', textAlign: 'center' },
  exercisePlanNotice: { color: '#C0392B', fontSize: 13, fontWeight: '700', lineHeight: 20, marginTop: 4 },
  questionnaireMeasurementLabel: { color: colors.mainText, fontSize: 12, fontWeight: '700', marginBottom: 6 },
  questionnaireMeasurementInputRow: { alignItems: 'center', flexDirection: 'row' },
  questionnaireMeasurementInput: { backgroundColor: '#FFFFFF', borderColor: colors.main, borderRadius: 7, borderWidth: 1, color: colors.mainText, flex: 1, fontSize: 14, height: 42, paddingHorizontal: 10 },
  questionnaireFreeTextInput: { backgroundColor: '#FFFFFF', borderColor: colors.main, borderRadius: 7, borderWidth: 1, color: colors.mainText, fontSize: 14, height: 42, paddingHorizontal: 10 },
  questionnaireUnit: { color: colors.mainText, fontSize: 12, fontWeight: '700', marginLeft: 6 },
});
