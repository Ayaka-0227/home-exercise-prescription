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
  { id: 'medicalHistory', title: '既往歴・医療情報', kind: 'multiSelect', options: ['高血圧', '糖尿病', '心疾患', '手術歴', '特になし'] },
  {
    id: 'body', title: '身体の悩み', kind: 'multiSelect', options: ['肩こり', '姿勢', '体力低下', '体重増加', '柔軟性の低下', '特になし'],
    postureParts: ['ストレートネック', '猫背', '反り腰'],
    flexibilityParts: ['肩関節', '股関節', '足関節', 'その他'],
  },
  {
    id: 'pain', title: '痛みについて', kind: 'painDetail',
    parts: ['首・肩', '腰', '膝', '股関節', 'その他'],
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
      '「立ちくらみ」や「眩暈」がしたり、意識を失ったことがありますか？',
      '家族に原因不明で突然なくなった人がいますか？',
      '医師から足腰に障害があると言われたことがありますか？（脊柱管狭窄症や変形性膝関節症、変形性股関節症などと診断されたことがある場合も含みます）',
      '運動すると足腰の痛みが悪化しますか？',
      '医師から運動を制限されていますか？',
      '骨折などで手術を受けたことがありますか？',
    ],
  },
  {
    id: 'physicalCheck', title: '身体機能チェック', kind: 'checklist', questions: [
      '5分以上続けて歩くことができる',
      '手すりなしで階段の昇り降りができる',
      '片足立ちで10秒以上バランスを保てる',
      'しゃがんだ姿勢から自力で立ち上がれる',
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
  const [screen, setScreen] = useState<'login' | 'signUp' | 'questionnaire'>('login');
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

  useEffect(() => {
    AsyncStorage.getItem(questionnaireAnswersStorageKey).then((storedAnswers) => {
      if (storedAnswers) {
        setQuestionnaireAnswers(JSON.parse(storedAnswers) as QuestionnaireAnswers);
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
      if (current[key] === value) {
        const next = { ...current };
        delete next[key];
        return next;
      }
      return { ...current, [key]: value };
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
    const postureParts = questionnaireAnswers['body.postureParts']?.split('|') ?? [];
    const flexibilityParts = questionnaireAnswers['body.flexibilityParts']?.split('|') ?? [];
    const hasShoulderConcern = bodyOptions.includes('肩こり');
    const hasStraightNeck = postureParts.includes('ストレートネック');
    const hasRoundBack = postureParts.includes('猫背');
    const hasKyphosis = postureParts.includes('反り腰');
    const hasShoulderFlexibility = flexibilityParts.includes('肩関節');
    const hasHipFlexibility = flexibilityParts.includes('股関節');
    const hasAnkleFlexibility = flexibilityParts.includes('足関節');

    const hasNeckMobilityQuestions = hasShoulderConcern || hasStraightNeck || hasRoundBack || hasShoulderFlexibility;
    const hasTrunkMobilityQuestions = hasRoundBack || hasKyphosis;
    const hasArmRaiseQuestions = hasShoulderConcern || hasStraightNeck || hasRoundBack || hasKyphosis || hasShoulderFlexibility;
    const hasWallGapQuestion = hasRoundBack || hasKyphosis || hasHipFlexibility;
    const hasLungeQuestions = hasRoundBack || hasKyphosis || hasHipFlexibility || hasAnkleFlexibility;

    return {
      hasArmRaiseQuestions,
      hasLungeQuestions,
      hasNeckMobilityQuestions,
      hasQuestions: hasNeckMobilityQuestions || hasTrunkMobilityQuestions || hasArmRaiseQuestions || hasWallGapQuestion || hasLungeQuestions,
      hasTrunkMobilityQuestions,
      hasWallGapQuestion,
    };
  };

  const isIndividualDiagnosisAnswered = () => {
    const context = getIndividualDiagnosisContext();
    if (!context.hasQuestions) return true;

    const neckDirections = ['前に倒す', '後ろに反らす', '右に傾ける', '左に傾ける', '右に捩じる', '左に捩じる'];
    const trunkDirections = ['前に倒す（前屈）', '後ろに反らす（後屈）'];

    const isMovementAnswered = (directions: readonly string[], prefix: string) => directions.every((direction) => {
      const answer = questionnaireAnswers[`individualDiagnosis.${prefix}.${direction}`];
      if (!answer) return false;
      if (answer === '動かしにくい') return Boolean(questionnaireAnswers[`individualDiagnosis.${prefix}.${direction}.difficultyDirection`] || questionnaireAnswers[`individualDiagnosis.${prefix}.${direction}.difficultyDirectionText`]?.trim());
      if (answer === '痛みがある') return Boolean(questionnaireAnswers[`individualDiagnosis.${prefix}.${direction}.painPart`]?.trim());
      return true;
    });

    const armAnswers = ['右腕', '左腕'].every((side) => {
      const level = questionnaireAnswers[`individualDiagnosis.armRaise.${side}`];
      const pain = questionnaireAnswers[`individualDiagnosis.armRaise.${side}.pain`];
      return Boolean(level && pain);
    });

    return (!context.hasNeckMobilityQuestions || isMovementAnswered(neckDirections, 'neck'))
      && (!context.hasTrunkMobilityQuestions || isMovementAnswered(trunkDirections, 'trunk'))
      && (!context.hasArmRaiseQuestions || armAnswers)
      && (!context.hasWallGapQuestion || Boolean(questionnaireAnswers['individualDiagnosis.wallGap']))
      && (!context.hasLungeQuestions || ['右脚', '左脚'].every((side) => Boolean(questionnaireAnswers[`individualDiagnosis.lunge.${side}`])));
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
        if (item.id === 'medicalHistory' && selected?.split('|').includes('手術歴')) {
          const surgeryHistoryAnswered = Boolean(
            questionnaireAnswers['medicalHistory.surgery.part']
            && questionnaireAnswers['medicalHistory.surgery.details']?.trim()
            && questionnaireAnswers['medicalHistory.surgery.timing']
            && questionnaireAnswers['medicalHistory.surgery.followUp']
            && questionnaireAnswers['medicalHistory.surgery.pain']
            && questionnaireAnswers['medicalHistory.surgery.exercisePermission'],
          );
          if (!surgeryHistoryAnswered) return false;
        }
        if (item.postureParts && selected?.split('|').includes('姿勢') && !questionnaireAnswers[`${item.id}.postureParts`]) {
          return false;
        }
        if (item.flexibilityParts && selected?.split('|').includes('柔軟性の低下')) {
          return Boolean(questionnaireAnswers[`${item.id}.flexibilityParts`]);
        }
        return true;
      }
      case 'painDetail': {
        const presence = getPainPresence(item.id);
        if (presence === 'いいえ') return true;
        if (presence !== 'はい') return false;
        const timing = questionnaireAnswers[`${item.id}.timing`];
        return Boolean(
          questionnaireAnswers[`${item.id}.part`]
          && questionnaireAnswers[`${item.id}.side`]
          && questionnaireAnswers[`${item.id}.intensity`]
          && timing
          && (timing !== '動作時' || questionnaireAnswers[`${item.id}.aggravatingMovement`]?.trim())
          && questionnaireAnswers[`${item.id}.onset.value`]?.trim()
          && questionnaireAnswers[`${item.id}.onset.unit`],
        );
      }
      case 'checklist':
        return item.questions.every((_, index) => Boolean(questionnaireAnswers[`${item.id}.${index}`]))
          && (!item.photos
            || questionnaireAnswers[`${item.id}.photosLater`] === 'true'
            || item.photos.every((photo) => Boolean(questionnaireAnswers[`${item.id}.${photo.id}`])));
      default:
        return false;
    }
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
                      {option === '手術歴' && selectedQuestionnaireItem.id === 'medicalHistory' && isSelected ? <View style={[styles.questionnaireMeasurement, styles.additionalConcernBlock]}>
                        <Text style={styles.questionnaireMeasurementLabel}>どの部位の手術を受けましたか？</Text>
                        {renderDiagnosisChoices('medicalHistory.surgery.part', ['頭部', '首', '肩', '腕', '腰', '股関節', '膝', 'その他'])}

                        <Text style={[styles.questionnaireMeasurementLabel, styles.hypertensionQuestionSpacing]}>どのような手術を受けましたか？</Text>
                        <TextInput
                          multiline
                          onChangeText={(value) => setQuestionnaireAnswer('medicalHistory.surgery.details', value)}
                          placeholder="手術名や内容を入力してください"
                          placeholderTextColor={colors.subText}
                          style={styles.questionnaireFreeTextInput}
                          value={questionnaireAnswers['medicalHistory.surgery.details'] ?? ''}
                        />

                        <Text style={[styles.questionnaireMeasurementLabel, styles.hypertensionQuestionSpacing]}>手術を受けた時期はいつですか？</Text>
                        {renderDiagnosisChoices('medicalHistory.surgery.timing', ['1か月以内', '1〜3か月', '3〜6か月', '6か月以上前'])}

                        <Text style={[styles.questionnaireMeasurementLabel, styles.hypertensionQuestionSpacing]}>現在も通院やリハビリを受けていますか？</Text>
                        {renderDiagnosisChoices('medicalHistory.surgery.followUp', ['はい', 'いいえ'])}

                        <Text style={[styles.questionnaireMeasurementLabel, styles.hypertensionQuestionSpacing]}>現在、手術した部位に痛みや違和感がありますか？</Text>
                        {renderDiagnosisChoices('medicalHistory.surgery.pain', ['はい', 'いいえ'])}

                        <Text style={[styles.questionnaireMeasurementLabel, styles.hypertensionQuestionSpacing]}>現在、運動を行う許可を医師から得ていますか？</Text>
                        {renderDiagnosisChoices('medicalHistory.surgery.exercisePermission', ['はい', 'いいえ', '確認していない'])}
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
                  {selectedQuestionnaireItem.parts.map((part) => <Pressable key={part} accessibilityRole="button" onPress={() => setQuestionnaireAnswer(`${selectedQuestionnaireItem.id}.part`, part)} style={[styles.answerButton, questionnaireAnswers[`${selectedQuestionnaireItem.id}.part`] === part && styles.answerButtonSelected]}>
                    <Text style={[styles.answerButtonText, questionnaireAnswers[`${selectedQuestionnaireItem.id}.part`] === part && styles.answerButtonTextSelected]}>{part}</Text>
                  </Pressable>)}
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
                const movementAnswers = ['問題なく動かせる', '動かしにくい', '痛みがある', 'ほとんど動かせない'];
                const neckDirections = ['前に倒す', '後ろに反らす', '右に傾ける', '左に傾ける', '右に捩じる', '左に捩じる'];
                const trunkDirections = ['前に倒す（前屈）', '後ろに反らす（後屈）'];
                const armLevels = ['お腹の高さまで', '胸・肩の高さまで', '目の高さまで', '耳の高さまで', '頭上まで完全に上げられる'];
                const lungeAnswers = ['突っ張り感なし', '少し突っ張る', '強く突っ張る', '痛みがある', '動作が難しい'];
                let sectionNumber = 0;
                const nextSectionNumber = () => ++sectionNumber;
                return <View style={styles.fieldList}>
                  {!context.hasQuestions ? <Text style={styles.checklistQuestion}>選択された痛み・悩みの部位に応じた追加質問はありません。</Text> : null}
                  {context.hasNeckMobilityQuestions ? <View style={styles.fieldBlock}>
                    <Text style={styles.individualSectionTitle}>{nextSectionNumber()}. 首を動かすことができますか？以下の6方向について、それぞれ確認してください。</Text>
                    {neckDirections.map((direction, directionIndex) => {
                      const key = `individualDiagnosis.neck.${direction}`;
                      const answer = questionnaireAnswers[key];
                      return <View key={direction} style={styles.questionnaireMeasurement}>
                        <Text style={styles.questionnaireMeasurementLabel}>{directionIndex + 1}. {direction}</Text>
                        {renderDiagnosisChoices(key, movementAnswers)}
                        {answer === '動かしにくい' ? <View style={styles.additionalConcernBlock}>
                          <Text style={styles.questionnaireMeasurementLabel}>動かしにくい方向を選択してください。</Text>
                          {renderDiagnosisChoices(`${key}.difficultyDirection`, neckDirections)}
                        </View> : null}
                        {answer === '痛みがある' ? <View style={styles.additionalConcernBlock}>
                          <Text style={styles.questionnaireMeasurementLabel}>痛みの部位を入力してください。</Text>
                          <TextInput onChangeText={(value) => setQuestionnaireAnswer(`${key}.painPart`, value)} placeholder="例：首、肩" placeholderTextColor={colors.subText} style={styles.questionnaireFreeTextInput} value={questionnaireAnswers[`${key}.painPart`] ?? ''} />
                        </View> : null}
                      </View>;
                    })}
                  </View> : null}
                  {context.hasTrunkMobilityQuestions ? <View style={styles.fieldBlock}>
                    <Text style={styles.individualSectionTitle}>{nextSectionNumber()}. 立った状態で、身体を前後に動かすことができますか？</Text>
                    {trunkDirections.map((direction, directionIndex) => {
                      const key = `individualDiagnosis.trunk.${direction}`;
                      const answer = questionnaireAnswers[key];
                      return <View key={direction} style={styles.questionnaireMeasurement}>
                        <Text style={styles.questionnaireMeasurementLabel}>{directionIndex + 1}. {direction}</Text>
                        {renderDiagnosisChoices(key, movementAnswers)}
                        {answer === '動かしにくい' ? <View style={styles.additionalConcernBlock}>
                          <Text style={styles.questionnaireMeasurementLabel}>動かしにくい方向を選択してください。</Text>
                          {renderDiagnosisChoices(`${key}.difficultyDirection`, trunkDirections)}
                        </View> : null}
                        {answer === '痛みがある' ? <View style={styles.additionalConcernBlock}>
                          <Text style={styles.questionnaireMeasurementLabel}>痛みの部位を入力してください。</Text>
                          <TextInput onChangeText={(value) => setQuestionnaireAnswer(`${key}.painPart`, value)} placeholder="痛みの部位を入力" placeholderTextColor={colors.subText} style={styles.questionnaireFreeTextInput} value={questionnaireAnswers[`${key}.painPart`] ?? ''} />
                        </View> : null}
                      </View>;
                    })}
                  </View> : null}
                  {context.hasArmRaiseQuestions ? <View style={styles.fieldBlock}>
                    <Text style={styles.individualSectionTitle}>{nextSectionNumber()}. 立った状態で、腕をどこまで上げることができますか？右腕・左腕をそれぞれ確認してください。</Text>
                    {['右腕', '左腕'].map((side, sideIndex) => {
                      const levelKey = `individualDiagnosis.armRaise.${side}`;
                      return <View key={side} style={styles.questionnaireMeasurement}>
                        <Text style={styles.questionnaireMeasurementLabel}>{sideIndex + 1}. {side}</Text>
                        {renderDiagnosisChoices(levelKey, armLevels)}
                        <Text style={[styles.questionnaireMeasurementLabel, styles.painSectionSpacing]}>動作中に痛みはありますか？</Text>
                        {renderDiagnosisChoices(`${levelKey}.pain`, ['はい', 'いいえ'])}
                      </View>;
                    })}
                  </View> : null}
                  {context.hasWallGapQuestion ? <View style={styles.fieldBlock}>
                    <Text style={styles.individualSectionTitle}>{nextSectionNumber()}. 壁に背中をつけて立ったとき、腰と壁の間にどのくらい隙間がありますか？</Text>
                    {renderDiagnosisChoices('individualDiagnosis.wallGap', ['隙間がほとんどない', '手のひら1枚程度', '拳1個程度', '分からない'])}
                  </View> : null}
                  {context.hasLungeQuestions ? <View style={styles.fieldBlock}>
                    <Text style={styles.individualSectionTitle}>{nextSectionNumber()}. ランジ姿勢をしたとき、後ろ脚側の股関節前面・足首に突っ張り感はありますか？右脚・左脚をそれぞれ確認してください。</Text>
                    {['右脚', '左脚'].map((side, sideIndex) => <View key={side} style={styles.questionnaireMeasurement}>
                      <Text style={styles.questionnaireMeasurementLabel}>{sideIndex + 1}. {side}</Text>
                      {renderDiagnosisChoices(`individualDiagnosis.lunge.${side}`, lungeAnswers)}
                    </View>)}
                  </View> : null}
                </View>;
              })() : null}

              {selectedQuestionnaireItem.kind === 'checklist' ? <View style={styles.checklist}>
                {selectedQuestionnaireItem.questions.map((question, index) => {
                  const questionKey = `${selectedQuestionnaireItem.id}.${index}`;
                  return <View key={questionKey} style={styles.checklistRow}>
                    <Text style={styles.checklistQuestion}>{question}</Text>
                    <View style={styles.checklistAnswerRow}>
                      {['はい', 'いいえ'].map((option) => <Pressable key={option} accessibilityRole="button" onPress={() => setQuestionnaireAnswer(questionKey, option)} style={[styles.checklistOptionButton, questionnaireAnswers[questionKey] === option && styles.answerButtonSelected]}>
                        <Text style={[styles.answerButtonText, questionnaireAnswers[questionKey] === option && styles.answerButtonTextSelected]}>{option}</Text>
                      </Pressable>)}
                    </View>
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
              && (selectedQuestionnaireItem.id !== 'goal' || questionnaireItems.every(isQuestionnaireItemAnswered)) ? <Pressable accessibilityRole="button" onPress={goToNextQuestionnaireItem} style={({ pressed }) => [styles.loginButton, styles.questionnaireNextButton, pressed && styles.pressed]}>
              <Text style={styles.loginButtonText}>{selectedQuestionnaireItem.id === individualDiagnosisPageId ? '完了' : '次へ'}</Text>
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
        </ScrollView> : screen === 'login' ? <View style={[styles.content, styles.loginContent]}>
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
  fieldList: { gap: 16 },
  fieldBlock: {},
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
  questionnaireMeasurement: { flex: 1 },
  additionalConcernBlock: { backgroundColor: '#EAF4F0', borderColor: '#8FB9A4', borderRadius: 8, borderWidth: 1, marginBottom: 4, marginTop: 10, padding: 12 },
  individualSectionTitle: { color: colors.mainText, fontSize: 14, fontWeight: '800', lineHeight: 21, marginBottom: 10 },
  questionnaireMeasurementLabel: { color: colors.mainText, fontSize: 12, fontWeight: '700', marginBottom: 6 },
  questionnaireMeasurementInputRow: { alignItems: 'center', flexDirection: 'row' },
  questionnaireMeasurementInput: { backgroundColor: '#FFFFFF', borderColor: colors.main, borderRadius: 7, borderWidth: 1, color: colors.mainText, flex: 1, fontSize: 14, height: 42, paddingHorizontal: 10 },
  questionnaireFreeTextInput: { backgroundColor: '#FFFFFF', borderColor: colors.main, borderRadius: 7, borderWidth: 1, color: colors.mainText, fontSize: 14, height: 42, paddingHorizontal: 10 },
  questionnaireUnit: { color: colors.mainText, fontSize: 12, fontWeight: '700', marginLeft: 6 },
});
