// What is said in the sample lesson, in every language: the learner's question, the tutor's eight sentences, and the
// two it says after the learner has tried it in English. Technical words stay in English, as they do in a live lesson.
import type { LanguageCode } from "../shared/languages";

interface Words {
  /** A different voice from the tutor's. */
  learner: string;
  ask: string;
  teach: [string, string, string, string, string, string, string, string];
  advise: [string, string];
}

export const ANSWER = "RAG finds the chunks that are closest to the question and puts them in the prompt, so the LLM answers from real documents. If the answer is wrong, I would improve the prompt.";
export const ANSWER_VOICE = "dev_en_conversational";
export const STRONGER =
  "RAG cuts your documents into chunks and stores them in a vector index. A question pulls the nearest chunks into the prompt, and the LLM answers from those. When an answer is wrong, I first check whether the right chunk was retrieved. If it wasn't, I fix the chunking or the search. If it was, I fix the prompt.";

export const WORDS: Record<LanguageCode, Words> = {
  "en-IN": {
    learner: "dev_en_conversational",
    ask: "What is RAG, and why does it sometimes fail?",
    teach: [
      "RAG lets an LLM look things up in your documents before it answers.",
      "First we cut the documents into chunks, and store each chunk as a point in a vector index.",
      "Your question becomes a point too, and the three nearest chunks are picked.",
      "Those chunks go into the prompt, and the LLM writes its answer from them.",
      "Now say the answer is wrong. First check: was the right chunk found?",
      "If it wasn't, fix the search.",
      "If it was, fix the prompt.",
      "Your turn. Say it back to me.",
    ],
    advise: ["Good, you explained where RAG gets its facts.", "But when it fails, check first whether the right chunk was found. If it never arrived, even a better prompt can't help."],
  },
  "hi-IN": {
    learner: "aditya_hi_conversational",
    ask: "RAG क्या होता है, और ये कभी-कभी fail क्यों होता है?",
    teach: [
      "RAG में LLM जवाब देने से पहले आपके documents में देख लेता है।",
      "पहले documents को छोटे chunks में काटते हैं, और हर chunk को vector index में एक point की तरह रखते हैं।",
      "आपका सवाल भी एक point बन जाता है, और सबसे पास के तीन chunks चुन लिए जाते हैं।",
      "ये chunks prompt में जाते हैं, और LLM इन्हीं से जवाब लिखता है।",
      "अब मान लीजिए जवाब गलत आया। पहले देखिए, सही chunk मिला था या नहीं?",
      "नहीं मिला, तो search ठीक कीजिए।",
      "मिला था, तो prompt ठीक कीजिए।",
      "अब आपकी बारी। इसे English में बोलकर देखिए।",
    ],
    advise: ["बढ़िया, RAG facts कहाँ से लाता है, ये आपने सही समझाया।", "पर fail होने पर पहले देखिए कि सही chunk मिला था या नहीं। वो पहुँचा ही नहीं, तो अच्छा prompt भी काम नहीं आएगा।"],
  },
  "bn-IN": {
    learner: "arnab_bn_conversation",
    ask: "RAG কী, আর এটা মাঝে মাঝে fail করে কেন?",
    teach: [
      "RAG-এ LLM উত্তর দেওয়ার আগে আপনার documents-এ খুঁজে দেখে নেয়।",
      "প্রথমে documents-কে ছোট ছোট chunks-এ কাটা হয়, আর প্রতিটা chunk-কে vector index-এ একটা point হিসেবে রাখা হয়।",
      "আপনার প্রশ্নটাও একটা point হয়ে যায়, আর সবচেয়ে কাছের তিনটে chunks বেছে নেওয়া হয়।",
      "ওই chunks prompt-এ যায়, আর সেখান থেকেই LLM উত্তর লেখে।",
      "এবার ধরুন উত্তরটা ভুল এল। আগে দেখুন, ঠিক chunk-টা পাওয়া গিয়েছিল কি না।",
      "না পাওয়া গেলে, search ঠিক করুন।",
      "পাওয়া গেলে, prompt ঠিক করুন।",
      "এবার আপনার পালা। এটা English-এ বলে দেখুন।",
    ],
    advise: ["দারুণ, RAG facts কোথা থেকে আনে, সেটা ঠিক বুঝিয়েছেন।", "কিন্তু fail করলে আগে দেখুন ঠিক chunk-টা পাওয়া গিয়েছিল কি না। ওটা না এলে ভালো prompt-ও কাজে আসবে না।"],
  },
  "gu-IN": {
    learner: "bhavik_gu_conversation",
    ask: "RAG શું છે, અને એ ક્યારેક fail કેમ થાય છે?",
    teach: [
      "RAG માં LLM જવાબ આપતા પહેલાં તમારા documents માં જોઈ લે છે.",
      "પહેલાં documents ને નાના chunks માં કાપીએ, અને દરેક chunk ને vector index માં એક point તરીકે રાખીએ.",
      "તમારો સવાલ પણ એક point બની જાય છે, અને સૌથી નજીકના ત્રણ chunks લઈ લેવાય છે.",
      "એ chunks prompt માં જાય છે, અને LLM એમાંથી જ જવાબ લખે છે.",
      "હવે માનો કે જવાબ ખોટો આવ્યો. પહેલાં જુઓ, સાચો chunk મળ્યો હતો કે નહીં?",
      "ન મળ્યો હોય, તો search સુધારો.",
      "મળ્યો હોય, તો prompt સુધારો.",
      "હવે તમારો વારો. આ English માં બોલી જુઓ.",
    ],
    advise: ["સરસ, RAG facts ક્યાંથી લાવે છે એ તમે બરાબર સમજાવ્યું.", "પણ fail થાય ત્યારે પહેલાં જુઓ કે સાચો chunk મળ્યો હતો કે નહીં. એ આવ્યો જ ન હોય, તો સારો prompt પણ કામ નહીં લાગે."],
  },
  "kn-IN": {
    learner: "chetan_kn_conversation",
    ask: "RAG ಅಂದ್ರೆ ಏನು, ಅದು ಕೆಲವೊಮ್ಮೆ ಯಾಕೆ fail ಆಗುತ್ತೆ?",
    teach: [
      "RAG ನಲ್ಲಿ LLM ಉತ್ತರ ಕೊಡೋ ಮುಂಚೆ ನಿಮ್ಮ documents ನಲ್ಲಿ ಹುಡುಕುತ್ತೆ.",
      "ಮೊದಲು documents ನ ಚಿಕ್ಕ chunks ಆಗಿ ಕತ್ತರಿಸಿ, ಪ್ರತಿ chunk ನ vector index ನಲ್ಲಿ ಒಂದು point ತರ ಇಡ್ತೀವಿ.",
      "ನಿಮ್ಮ ಪ್ರಶ್ನೆನೂ ಒಂದು point ಆಗುತ್ತೆ, ಅದಕ್ಕೆ ತುಂಬಾ ಹತ್ತಿರ ಇರೋ ಮೂರು chunks ನ ತಗೋತೀವಿ.",
      "ಆ chunks prompt ಒಳಗೆ ಹೋಗುತ್ತೆ, ಅದರಿಂದಲೇ LLM ಉತ್ತರ ಬರೆಯುತ್ತೆ.",
      "ಈಗ ಉತ್ತರ ತಪ್ಪಾಗಿ ಬಂತು ಅಂದ್ಕೊಳ್ಳಿ. ಮೊದಲು ನೋಡಿ, ಸರಿಯಾದ chunk ಸಿಕ್ಕಿತ್ತಾ?",
      "ಸಿಕ್ಕಿಲ್ಲ ಅಂದ್ರೆ, search ನ ಸರಿ ಮಾಡಿ.",
      "ಸಿಕ್ಕಿತ್ತು ಅಂದ್ರೆ, prompt ನ ಸರಿ ಮಾಡಿ.",
      "ಈಗ ನಿಮ್ಮ ಸರದಿ. ಇದನ್ನ English ನಲ್ಲಿ ಹೇಳಿ ನೋಡಿ.",
    ],
    advise: ["ಚೆನ್ನಾಗಿದೆ, RAG facts ನ ಎಲ್ಲಿಂದ ತರುತ್ತೆ ಅಂತ ಸರಿಯಾಗಿ ಹೇಳಿದ್ರಿ.", "ಆದ್ರೆ fail ಆದಾಗ, ಸರಿಯಾದ chunk ಸಿಕ್ಕಿತ್ತಾ ಅಂತ ಮೊದಲು ನೋಡಿ. ಅದು ಬಂದೇ ಇಲ್ಲ ಅಂದ್ರೆ, ಒಳ್ಳೆ prompt ಕೂಡ ಸಹಾಯ ಮಾಡಲ್ಲ."],
  },
  "ml-IN": {
    learner: "midhun_ml_companion",
    ask: "RAG എന്താണ്, അത് ചിലപ്പോൾ fail ആകുന്നത് എന്തുകൊണ്ടാണ്?",
    teach: [
      "RAG-ൽ LLM ഉത്തരം പറയുന്നതിന് മുമ്പ് നിങ്ങളുടെ documents-ൽ നോക്കും.",
      "ആദ്യം documents ചെറിയ chunks ആയി മുറിച്ച്, ഓരോ chunk-ഉം vector index-ൽ ഒരു point ആയി വെക്കും.",
      "നിങ്ങളുടെ ചോദ്യവും ഒരു point ആകും, അതിനോട് ഏറ്റവും അടുത്തുള്ള മൂന്ന് chunks എടുക്കും.",
      "ആ chunks prompt-ലേക്ക് പോകും, അതിൽ നിന്നാണ് LLM ഉത്തരം എഴുതുന്നത്.",
      "ഇനി ഉത്തരം തെറ്റിയെന്ന് കരുതുക. ആദ്യം നോക്കൂ, ശരിയായ chunk കിട്ടിയിരുന്നോ?",
      "കിട്ടിയില്ലെങ്കിൽ, search ശരിയാക്കുക.",
      "കിട്ടിയെങ്കിൽ, prompt ശരിയാക്കുക.",
      "ഇനി നിങ്ങളുടെ ഊഴം. ഇത് English-ൽ പറഞ്ഞു നോക്കൂ.",
    ],
    advise: ["നന്നായി, RAG facts എവിടെ നിന്ന് എടുക്കുന്നു എന്ന് ശരിയായി പറഞ്ഞു.", "പക്ഷേ fail ആകുമ്പോൾ, ശരിയായ chunk കിട്ടിയോ എന്ന് ആദ്യം നോക്കണം. അത് വന്നിട്ടേയില്ലെങ്കിൽ, നല്ല prompt കൊണ്ടും കാര്യമില്ല."],
  },
  "mr-IN": {
    learner: "nilesh_mr_conversation",
    ask: "RAG म्हणजे काय, आणि ते कधी कधी fail का होतं?",
    teach: [
      "RAG मध्ये LLM उत्तर देण्याआधी तुमच्या documents मध्ये शोधून पाहतं.",
      "आधी documents चे छोटे chunks केले जातात, आणि प्रत्येक chunk vector index मध्ये एका point सारखा ठेवला जातो.",
      "तुमचा प्रश्नही एक point बनतो, आणि सगळ्यात जवळचे तीन chunks निवडले जातात.",
      "ते chunks prompt मध्ये जातात, आणि त्यातूनच LLM उत्तर लिहितं.",
      "आता समजा उत्तर चुकलं. आधी बघा, योग्य chunk सापडला होता का?",
      "नसेल सापडला, तर search सुधारा.",
      "सापडला असेल, तर prompt सुधारा.",
      "आता तुमची पाळी. हे English मध्ये बोलून बघा.",
    ],
    advise: ["छान, RAG facts कुठून आणतं ते तुम्ही बरोबर सांगितलं.", "पण fail झाल्यावर आधी बघा की योग्य chunk सापडला होता का. तो आलाच नसेल, तर चांगला prompt सुद्धा उपयोगी पडणार नाही."],
  },
  "od-IN": {
    learner: "debasish_or_narration",
    ask: "RAG କ'ଣ, ଆଉ ଏହା ବେଳେବେଳେ କାହିଁକି fail ହୁଏ?",
    teach: [
      "RAG ରେ LLM ଉତ୍ତର ଦେବା ଆଗରୁ ଆପଣଙ୍କ documents ରେ ଖୋଜି ଦେଖେ।",
      "ପ୍ରଥମେ documents କୁ ଛୋଟ ଛୋଟ chunks ରେ କାଟାଯାଏ, ଆଉ ପ୍ରତ୍ୟେକ chunk କୁ vector index ରେ ଗୋଟିଏ point ଭାବେ ରଖାଯାଏ।",
      "ଆପଣଙ୍କ ପ୍ରଶ୍ନ ମଧ୍ୟ ଗୋଟିଏ point ହୋଇଯାଏ, ଆଉ ସବୁଠାରୁ ପାଖର ତିନୋଟି chunks ବଛାଯାଏ।",
      "ସେହି chunks prompt କୁ ଯାଏ, ଆଉ ସେଥିରୁ ହିଁ LLM ଉତ୍ତର ଲେଖେ।",
      "ଏବେ ଧରନ୍ତୁ ଉତ୍ତର ଭୁଲ ଆସିଲା। ପ୍ରଥମେ ଦେଖନ୍ତୁ, ଠିକ୍ chunk ମିଳିଥିଲା କି ନାହିଁ?",
      "ମିଳି ନଥିଲେ, search ଠିକ୍ କରନ୍ତୁ।",
      "ମିଳିଥିଲେ, prompt ଠିକ୍ କରନ୍ତୁ।",
      "ଏବେ ଆପଣଙ୍କ ପାଳି। ଏହାକୁ English ରେ କହି ଦେଖନ୍ତୁ।",
    ],
    advise: ["ବଢ଼ିଆ, RAG facts କେଉଁଠୁ ଆଣେ, ତାହା ଆପଣ ଠିକ୍ ବୁଝାଇଲେ।", "କିନ୍ତୁ fail ହେଲେ ପ୍ରଥମେ ଦେଖନ୍ତୁ ଠିକ୍ chunk ମିଳିଥିଲା କି ନାହିଁ। ତାହା ଆସି ନଥିଲେ, ଭଲ prompt ମଧ୍ୟ କାମରେ ଆସିବ ନାହିଁ।"],
  },
  "pa-IN": {
    learner: "harpreet_pa_narration",
    ask: "RAG ਕੀ ਹੁੰਦਾ ਹੈ, ਤੇ ਇਹ ਕਦੇ-ਕਦੇ fail ਕਿਉਂ ਹੁੰਦਾ ਹੈ?",
    teach: [
      "RAG ਵਿੱਚ LLM ਜਵਾਬ ਦੇਣ ਤੋਂ ਪਹਿਲਾਂ ਤੁਹਾਡੇ documents ਵਿੱਚ ਦੇਖ ਲੈਂਦਾ ਹੈ।",
      "ਪਹਿਲਾਂ documents ਨੂੰ ਛੋਟੇ chunks ਵਿੱਚ ਕੱਟਦੇ ਹਾਂ, ਤੇ ਹਰ chunk ਨੂੰ vector index ਵਿੱਚ ਇੱਕ point ਵਾਂਗ ਰੱਖਦੇ ਹਾਂ।",
      "ਤੁਹਾਡਾ ਸਵਾਲ ਵੀ ਇੱਕ point ਬਣ ਜਾਂਦਾ ਹੈ, ਤੇ ਸਭ ਤੋਂ ਨੇੜੇ ਦੇ ਤਿੰਨ chunks ਚੁਣ ਲਏ ਜਾਂਦੇ ਹਨ।",
      "ਉਹ chunks prompt ਵਿੱਚ ਜਾਂਦੇ ਹਨ, ਤੇ LLM ਉਹਨਾਂ ਤੋਂ ਹੀ ਜਵਾਬ ਲਿਖਦਾ ਹੈ।",
      "ਹੁਣ ਮੰਨ ਲਓ ਜਵਾਬ ਗਲਤ ਆਇਆ। ਪਹਿਲਾਂ ਦੇਖੋ, ਸਹੀ chunk ਮਿਲਿਆ ਸੀ ਜਾਂ ਨਹੀਂ?",
      "ਨਹੀਂ ਮਿਲਿਆ, ਤਾਂ search ਠੀਕ ਕਰੋ।",
      "ਮਿਲਿਆ ਸੀ, ਤਾਂ prompt ਠੀਕ ਕਰੋ।",
      "ਹੁਣ ਤੁਹਾਡੀ ਵਾਰੀ। ਇਹਨੂੰ English ਵਿੱਚ ਬੋਲ ਕੇ ਦੇਖੋ।",
    ],
    advise: ["ਵਧੀਆ, RAG facts ਕਿੱਥੋਂ ਲਿਆਉਂਦਾ ਹੈ, ਇਹ ਤੁਸੀਂ ਸਹੀ ਸਮਝਾਇਆ।", "ਪਰ fail ਹੋਣ ਤੇ ਪਹਿਲਾਂ ਦੇਖੋ ਕਿ ਸਹੀ chunk ਮਿਲਿਆ ਸੀ ਜਾਂ ਨਹੀਂ। ਉਹ ਪਹੁੰਚਿਆ ਹੀ ਨਹੀਂ, ਤਾਂ ਵਧੀਆ prompt ਵੀ ਕੰਮ ਨਹੀਂ ਆਵੇਗਾ।"],
  },
  "ta-IN": {
    learner: "gokul_ta_narration",
    ask: "RAG-னா என்ன, அது சில நேரம் ஏன் fail ஆகுது?",
    teach: [
      "RAG-ல LLM பதில் சொல்றதுக்கு முன்னாடி உங்க documents-ல தேடிப் பாக்கும்.",
      "முதல்ல documents-அ சின்ன chunks-ஆ வெட்டி, ஒவ்வொரு chunk-ஐயும் vector index-ல ஒரு point-ஆ வைப்போம்.",
      "உங்க கேள்வியும் ஒரு point ஆகும், அதுக்கு ரொம்ப பக்கத்துல இருக்கிற மூணு chunks-அ எடுப்போம்.",
      "அந்த chunks prompt-க்குள்ள போகும், அதை வெச்சு LLM பதில் எழுதும்.",
      "இப்போ பதில் தப்பா வந்தா, முதல்ல பாருங்க: சரியான chunk கிடைச்சதா?",
      "கிடைக்கலைன்னா, search-அ சரி பண்ணுங்க.",
      "கிடைச்சிருந்தா, prompt-அ சரி பண்ணுங்க.",
      "இப்போ உங்க turn. இதை English-ல சொல்லிப் பாருங்க.",
    ],
    advise: ["நல்லா இருக்கு, RAG எங்கிருந்து facts எடுக்குதுன்னு சரியா சொன்னீங்க.", "ஆனா fail ஆகும்போது, சரியான chunk கிடைச்சதான்னு முதல்ல பாருங்க. அது வரவே இல்லைன்னா, நல்ல prompt இருந்தும் பிரயோஜனம் இல்ல."],
  },
  "te-IN": {
    learner: "charan_te_companion",
    ask: "RAG అంటే ఏంటి, అది కొన్నిసార్లు ఎందుకు fail అవుతుంది?",
    teach: [
      "RAG లో LLM సమాధానం చెప్పే ముందు మీ documents లో వెతుకుతుంది.",
      "ముందు documents ని చిన్న chunks గా కట్ చేసి, ప్రతి chunk ని vector index లో ఒక point లా పెడతాం.",
      "మీ ప్రశ్న కూడా ఒక point అవుతుంది, దానికి బాగా దగ్గరగా ఉన్న మూడు chunks ని తీసుకుంటాం.",
      "ఆ chunks prompt లోకి వెళ్తాయి, వాటి నుంచే LLM సమాధానం రాస్తుంది.",
      "ఇప్పుడు సమాధానం తప్పుగా వచ్చిందనుకోండి. ముందు చూడండి, సరైన chunk దొరికిందా?",
      "దొరకకపోతే, search ని సరిచేయండి.",
      "దొరికి ఉంటే, prompt ని సరిచేయండి.",
      "ఇప్పుడు మీ వంతు. దీన్ని English లో చెప్పి చూడండి.",
    ],
    advise: ["బాగుంది, RAG facts ఎక్కడి నుంచి తెస్తుందో సరిగ్గా చెప్పారు.", "కానీ fail అయినప్పుడు, సరైన chunk దొరికిందో లేదో ముందు చూడండి. అది రాకపోతే, మంచి prompt కూడా సహాయం చేయలేదు."],
  },
};
