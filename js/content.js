import { countWords, findSentence } from './text.js';

export const LEVELS = [
  { id: 1, label: 'Mới bắt đầu', tag: 'A1', desc: 'Biết vài từ rời, đọc câu ngắn đơn giản.' },
  { id: 2, label: 'Biết chút chút', tag: 'A2', desc: 'Hiểu câu ngắn quen thuộc, đọc chậm rãi.' },
  { id: 3, label: 'Khá thoải mái', tag: 'B1', desc: 'Đọc truyện ngắn, nắm được ý chính.' },
  { id: 4, label: 'Muốn giỏi hơn', tag: 'B2', desc: 'Đọc thoải mái, muốn tự nhiên và sâu hơn.' },
];

export const TOPICS = [
  { id: 'farm', label: 'Vườn & thiên nhiên', hint: 'gardens, rubber or fruit trees, weather, seasons, animals, quiet outdoor life' },
  { id: 'family', label: 'Gia đình & nuôi con', hint: 'family life, children, meals at home, small parenting moments, grandparents' },
  { id: 'work', label: 'Công việc & đội nhóm', hint: 'workplace, leading a small team, planning, mistakes and solutions, pride in good work' },
  { id: 'daily', label: 'Đời sống thường ngày', hint: 'coffee shops, markets, neighbours, errands, small daily surprises' },
  { id: 'travel', label: 'Du lịch & ẩm thực', hint: 'travel, street food, new places, ordering food, road trips' },
  { id: 'story', label: 'Chuyện kể & tiếng cười', hint: 'short funny or touching stories with a twist, folk-tale feel, humour' },
];

export const TIPS = [
  'Không cần hiểu từng từ. Hiểu được ý cả câu là giỏi rồi.',
  'Cứ chạm vào cụm từ bạn thấy lạ. Gặp lại vài lần là tự khắc quen.',
  'Đừng sợ nói sai. Người bản xứ cũng nói sai mỗi ngày.',
  'Nghe trước, nhìn sau — mắt hay đánh lừa tai lắm.',
  'Nhại theo đúng cảm xúc trong câu hay hơn là đọc từng chữ.',
  'Một cụm từ dùng được ngay hôm nay đáng hơn mười từ nằm im trong sách.',
  'Não nhớ giọng nói, không nhớ bảng quy tắc.',
  'Bạn không cần học thuộc — chỉ cần gặp lại đủ nhiều lần.',
  'Chuyện nào bạn thấy thú vị thì tự nhiên bạn sẽ nhớ.',
  'Hôm nào lười, mở một câu chuyện nghe vài phút cũng đã là một ngày.',
];

export const SCENES = [
  {
    id: 'free',
    label: 'Tán gẫu',
    hint: 'Kể gì cũng được — hôm nay, công việc, một chuyện vui.',
    prompt: 'Have a relaxed, friendly everyday conversation. Let the learner lead the topic.',
  },
  {
    id: 'cafe',
    label: 'Gọi cà phê',
    hint: 'Bạn là khách, gia sư là nhân viên quán. Thử: “Hi, can I get a coffee, please?”',
    prompt:
      'Role-play: you are a friendly barista at a small coffee shop. The learner is the customer. Stay in character, take the order step by step, and ask one simple question at a time.',
  },
  {
    id: 'work',
    label: 'Kể chuyện công việc',
    hint: 'Gia sư là đồng nghiệp tò mò hỏi thăm về đội nhóm và ngày làm việc của bạn.',
    prompt:
      'Role-play: you are a curious, friendly colleague. Ask the learner about their work, their team and their day. Keep it light and practical.',
  },
  {
    id: 'story',
    label: 'Kể lại truyện hôm nay',
    hint: 'Thử kể lại câu chuyện hôm nay bằng hai ba câu của bạn.',
    prompt:
      'The learner will try to retell a short story they read today. Ask simple questions about it (who, where, what happened, how it ended) as if you had not read it. React to their answers warmly.',
  },
];

const RAW_STORIES = [
  // ---------- Level 1 (A1) ----------
  {
    id: 'a1-first-light',
    level: 1,
    topic: 'farm',
    title: 'The First Light',
    titleVi: 'Ánh sáng đầu ngày',
    body:
      "Every morning, Minh walks to the garden before sunrise. The air is cool and smells of wet grass. He checks the trees and smiles. A small bird sings on the fence. “Good morning,” he says softly. The day begins slowly, and that feels good.",
    chunks: [
      { en: 'before sunrise', vi: 'trước khi mặt trời mọc', note: 'Chỉ khoảng thời gian sớm tinh mơ, trước khi trời sáng hẳn.' },
      { en: 'smells of wet grass', vi: 'thoang mùi cỏ ướt', note: 'Cách nói rất tự nhiên về mùi: “smells of + thứ gì”.' },
      { en: 'feels good', vi: 'thấy dễ chịu, thích lắm', note: 'Câu kết nhẹ nhàng: “that feels good” — thế mới thấy sướng.' },
    ],
    questions: [
      {
        q: 'When does Minh walk to the garden?',
        options: ['Before sunrise', 'After lunch', 'At noon'],
        answer: 0,
        why: 'Câu đầu tiên nói “before sunrise” — trước khi mặt trời mọc.',
      },
      {
        q: 'How does Minh feel about the slow morning?',
        options: ['It feels good to him', 'He is worried', 'He is in a hurry'],
        answer: 0,
        why: '“That feels good” nghĩa là anh ấy thấy dễ chịu, thích buổi sáng chậm rãi đó.',
      },
    ],
  },
  {
    id: 'a1-coffee-for-two',
    level: 1,
    topic: 'daily',
    title: 'Coffee for Two',
    titleVi: 'Cà phê cho hai người',
    body:
      "Linh goes to the small coffee shop on her street. “One hot coffee, please,” she says. The shopkeeper smiles and gives her two cups. “For you and your friend?” he asks. Linh laughs. “No, just for me!” She drinks one cup now and takes one for later.",
    chunks: [
      { en: 'on her street', vi: 'ngay trên con phố của cô ấy', note: 'Nói đồ ở ngay khu mình ở: “the shop on my street”.' },
      { en: 'One hot coffee, please', vi: 'cho tôi một cà phê nóng', note: 'Mẫu câu gọi đồ uống gọn và lịch sự: “One …, please.”' },
      { en: 'for later', vi: 'để dành lúc sau', note: '“Take one for later” — cầm một phần để lát nữa dùng.' },
    ],
    questions: [
      {
        q: 'What does Linh order?',
        options: ['One hot coffee', 'Two cold drinks', 'A cup of tea'],
        answer: 0,
        why: 'Cô ấy nói: “One hot coffee, please.”',
      },
      {
        q: 'Why does the shopkeeper give her two cups?',
        options: ['He thinks it is for her and a friend', 'She is very thirsty', 'There is a sale today'],
        answer: 0,
        why: 'Anh ấy hỏi “For you and your friend?” — tưởng Linh mua cho hai người.',
      },
    ],
  },
  {
    id: 'a1-grandpas-hat',
    level: 1,
    topic: 'family',
    title: "Grandpa's Hat",
    titleVi: 'Chiếc mũ của ông',
    body:
      "Grandpa always wears a brown hat in the garden. One day, the wind takes it away. It flies over the fence and lands on a tree. Grandpa laughs. “Well,” he says, “now the tree has a hat!” His granddaughter claps her hands. They find a long stick and get the hat back together.",
    chunks: [
      { en: 'takes it away', vi: 'mang nó đi mất', note: '“Take something away” — mang thứ gì đi khỏi chỗ đó.' },
      { en: 'lands on a tree', vi: 'đậu lên một cái cây', note: '“Land on” dùng cho vật bay rồi dừng lại ở đâu đó.' },
      { en: 'get the hat back', vi: 'lấy lại chiếc mũ', note: '“Get something back” — lấy lại thứ đã mất.' },
    ],
    questions: [
      {
        q: 'Where does the hat land?',
        options: ['On a tree', 'In a river', 'On the roof'],
        answer: 0,
        why: '“It flies over the fence and lands on a tree.”',
      },
      {
        q: 'What do they use to get the hat back?',
        options: ['A long stick', 'A ladder', 'A rope'],
        answer: 0,
        why: '“They find a long stick…” — họ dùng một cây gậy dài.',
      },
    ],
  },
  {
    id: 'a1-patient-cat',
    level: 1,
    topic: 'story',
    title: 'The Patient Cat',
    titleVi: 'Chú mèo kiên nhẫn',
    body:
      "A cat sits by a hole in the garden wall. She waits. An hour passes. A bird lands near the hole. The cat does not move. Then the bird flies away. The cat stands up and walks to her bowl. “No fish today,” she seems to say. “But what a nice rest!”",
    chunks: [
      { en: 'sits by', vi: 'ngồi bên cạnh', note: '“By” ở đây là gần, bên cạnh: “sit by the window”.' },
      { en: 'An hour passes', vi: 'một giờ trôi qua', note: 'Cách kể thời gian trôi qua thật gọn.' },
      { en: 'what a nice rest', vi: 'thật là một lần nghỉ ngơi thích thật', note: 'Câu cảm thán “What a + tính từ + danh từ!”' },
    ],
    questions: [
      {
        q: 'What does the cat do while she waits?',
        options: ['She does not move', 'She sings', 'She runs around'],
        answer: 0,
        why: '“The cat does not move.” — mèo nằm im, không nhúc nhích.',
      },
      {
        q: 'How does the cat feel at the end?',
        options: ['Relaxed and happy with her rest', 'Angry at the bird', 'Scared of the hole'],
        answer: 0,
        why: '“But what a nice rest!” — mèo thấy được nghỉ ngơi thế là thích rồi.',
      },
    ],
  },

  // ---------- Level 2 (A2) ----------
  {
    id: 'a2-late-rain',
    level: 2,
    topic: 'farm',
    title: 'The Late Rain',
    titleVi: 'Cơn mưa muộn',
    body:
      "All week, the rubber trees were thirsty. Every afternoon, Ba looked at the sky and said, “Maybe today.” But the clouds just passed by. On Friday evening, the rain finally came. It started soft, then louder, and soon the whole garden was singing. Ba stood by the door with a cup of tea and listened. “When it comes late,” he said, “you learn to be patient.”",
    chunks: [
      { en: 'passed by', vi: 'trôi qua ngang (không mưa)', note: '“Pass by” — đi ngang qua rồi đi mất.' },
      { en: 'the rain finally came', vi: 'cơn mưa cuối cùng cũng đến', note: '“Finally” đặt trước động từ để nhấn mạnh là cuối cùng cũng…' },
      { en: 'learn to be patient', vi: 'học cách kiên nhẫn', note: '“Learn to be + tính từ” nghe rất đời thường.' },
    ],
    questions: [
      {
        q: 'Why did Ba look at the sky every afternoon?',
        options: ['He was waiting for rain', 'He wanted to see birds', 'He felt cold'],
        answer: 0,
        why: 'Cây đang “khát” cả tuần, Ba ngóng mưa mỗi chiều.',
      },
      {
        q: 'What did Ba think about the late rain?',
        options: ['It teaches you to be patient', 'It is bad for the trees', 'It is too cold'],
        answer: 0,
        why: '“When it comes late, you learn to be patient.”',
      },
    ],
  },
  {
    id: 'a2-new-boy',
    level: 2,
    topic: 'work',
    title: 'The New Boy',
    titleVi: 'Cậu bé mới',
    body:
      "On Monday, a new boy joined the team. He was quiet and kept his eyes on the ground. At lunch, nobody sat near him. Tan took his rice box and sat down beside him. “How do you like the work?” he asked. The boy looked up and smiled. “It’s hard,” he said, “but I think I can do it.” By the end of the week, he was laughing with everyone.",
    chunks: [
      { en: 'kept his eyes on the ground', vi: 'cứ cúi gằm nhìn xuống đất', note: 'Mô tả người ngại, chưa dám nhìn ai.' },
      { en: 'sat down beside him', vi: 'ngồi xuống ngay bên cạnh cậu ấy', note: '“Beside” là bên cạnh: “sit beside me”.' },
      { en: 'By the end of the week', vi: 'đến cuối tuần', note: 'Mốc thời gian hay dùng: “by the end of the day / the week”.' },
    ],
    questions: [
      {
        q: 'Why was the new boy quiet?',
        options: ['He was shy', 'He was angry', 'He was sick'],
        answer: 0,
        why: 'Cậu ấy “kept his eyes on the ground” — ngại ngùng, chưa dám nhìn ai.',
      },
      {
        q: 'What did Tan do at lunch?',
        options: ['He sat beside the new boy', 'He ate alone', 'He called the manager'],
        answer: 0,
        why: 'Tan bưng hộp cơm sang ngồi cạnh cậu bé mới.',
      },
    ],
  },
  {
    id: 'a2-night-market',
    level: 2,
    topic: 'travel',
    title: 'The Night Market',
    titleVi: 'Chợ đêm',
    body:
      "We arrived in the old town after dark. The night market was full of light, music, and the smell of grilled fish. My friend wanted noodles, so we sat on small plastic chairs by the street. A woman cooked in front of us and smiled. The food was cheap and delicious. We ate until we could not walk!",
    chunks: [
      { en: 'after dark', vi: 'sau khi trời tối hẳn', note: '“After dark” = sau khi trời đã tối, không phải “after dark” màu tối nhé.' },
      { en: 'in front of us', vi: 'ngay trước mặt chúng tôi', note: '“In front of” — ở phía trước.' },
      { en: 'ate until we could not walk', vi: 'ăn đến mức no không đi nổi', note: '“Until” để kể kết quả: ăn mãi đến khi không đi nổi.' },
    ],
    questions: [
      {
        q: 'What did the friend want to eat?',
        options: ['Noodles', 'Grilled fish', 'Rice'],
        answer: 0,
        why: '“My friend wanted noodles.”',
      },
      {
        q: 'How was the food?',
        options: ['Cheap and delicious', 'Expensive and cold', 'Small and sweet'],
        answer: 0,
        why: '“The food was cheap and delicious.”',
      },
    ],
  },
  {
    id: 'a2-phone-call',
    level: 2,
    topic: 'family',
    title: 'The Phone Call',
    titleVi: 'Cuộc gọi',
    body:
      "My mother lives far away, so I call her every Sunday night. Usually we talk about the weather and the neighbours’ news. Last night, she asked, “Are you eating well?” I laughed, because she asks me the same thing every time. Then she said something new: “I read a book you would like.” It was only one sentence, but it made me smile all evening.",
    chunks: [
      { en: 'far away', vi: 'ở xa', note: '“Live far away” — sống ở nơi xa.' },
      { en: 'every Sunday night', vi: 'tối Chủ nhật nào cũng vậy', note: '“Every + thứ + buổi” để nói thói quen.' },
      { en: 'all evening', vi: 'suốt cả buổi tối', note: '“Smile all evening” — cười suốt buổi tối.' },
    ],
    questions: [
      {
        q: 'When does the writer call his mother?',
        options: ['Sunday nights', 'Monday mornings', 'Every afternoon'],
        answer: 0,
        why: '“I call her every Sunday night.”',
      },
      {
        q: 'Why did the last call feel special?',
        options: ['His mother talked about a book he would like', 'His mother was angry', 'She forgot his name'],
        answer: 0,
        why: 'Lần này mẹ nói điều mới: “I read a book you would like.”',
      },
    ],
  },

  // ---------- Level 3 (B1) ----------
  {
    id: 'b1-old-tapper',
    level: 3,
    topic: 'farm',
    title: 'The Old Tapper',
    titleVi: 'Người cạo mủ lâu năm',
    body:
      "Uncle Nam has tapped rubber trees for more than thirty years. He says he can tell the weather by the way the leaves sound at dawn. “When the wind stays low and the air is heavy,” he explains, “the trees have something to give.” Young workers often ask him for advice. He never gives long speeches. He simply shows them how to hold the knife, where to look, and when to stop. “The trees are patient,” he likes to say. “We should be, too.”",
    chunks: [
      { en: 'at dawn', vi: 'lúc tờ mờ sáng', note: '“Dawn” là lúc trời vừa hửng sáng, sớm hơn “sunrise” một chút.' },
      { en: 'have something to give', vi: 'có gì đó để cho đi', note: 'Cách nói hình ảnh, rất hợp khi nói về cây cối, đất trời.' },
      { en: 'likes to say', vi: 'hay nói rằng', note: '“He likes to say…” — ông ấy hay nói câu đó.' },
    ],
    questions: [
      {
        q: 'How can Uncle Nam tell the weather?',
        options: ['By the sound of the leaves at dawn', 'By the radio', 'By his old watch'],
        answer: 0,
        why: '“He can tell the weather by the way the leaves sound at dawn.”',
      },
      {
        q: 'How does Uncle Nam give advice?',
        options: ['He shows by doing, without long speeches', 'He writes long notes', 'He sends messages every day'],
        answer: 0,
        why: '“He never gives long speeches. He simply shows them…”',
      },
    ],
  },
  {
    id: 'b1-wrong-bus',
    level: 3,
    topic: 'daily',
    title: 'The Wrong Bus',
    titleVi: 'Chuyến xe lạc',
    body:
      "Last Tuesday, Hoa got on the wrong bus. She only noticed when the streets became strange and the driver called out a name she had never heard. For a moment, she felt silly. Then she smiled: she had the whole afternoon, so why not make the most of it? She got off at the next stop and found a tiny bookshop she had never noticed before. Sometimes, a wrong turn takes you to the right place.",
    chunks: [
      { en: 'got on the wrong bus', vi: 'lên nhầm xe buýt', note: '“Get on” dùng cho xe buýt, tàu; “get off” là xuống.' },
      { en: 'make the most of it', vi: 'tận hưởng chuyện đó cho trọn vẹn', note: 'Cụm rất hay: biến tình huống dở thành cơ hội.' },
      { en: 'a wrong turn takes you to the right place', vi: 'đi lạc một chút lại tới đúng chỗ', note: 'Câu kết có chút triết lý, dùng khi an ủi ai đó.' },
    ],
    questions: [
      {
        q: 'Why did Hoa stay calm about her mistake?',
        options: ['She had the whole afternoon free', 'The ticket was very cheap', 'She knew the driver'],
        answer: 0,
        why: '“She had the whole afternoon, so why not make the most of it?”',
      },
      {
        q: 'What did she find at the next stop?',
        options: ['A tiny bookshop', 'A new job', 'An old friend'],
        answer: 0,
        why: '“She got off at the next stop and found a tiny bookshop…”',
      },
    ],
  },
  {
    id: 'b1-shortcut',
    level: 3,
    topic: 'work',
    title: "The Shortcut That Wasn't",
    titleVi: 'Lối tắt hoá ra không phải',
    body:
      "The team had a deadline, and everyone wanted to finish early. Someone suggested skipping the final check: “The numbers look fine.” Minh, the youngest, quietly reminded them of last year — a report with one small mistake that took a whole week to fix. Nobody argued. They stayed an extra hour and checked everything slowly. When the report finally went out, it was correct. “Slow is smooth, and smooth is fast,” Minh said, packing his bag.",
    chunks: [
      { en: 'a whole week to fix', vi: 'cả một tuần để sửa', note: '“A whole week” nhấn mạnh là nguyên cả tuần.' },
      { en: 'an extra hour', vi: 'thêm một tiếng nữa', note: '“Stay an extra hour” — nán lại thêm một tiếng.' },
      { en: 'Slow is smooth, and smooth is fast', vi: 'chậm mà chắc, chắc thì nhanh', note: 'Câu cửa miệng của dân quân đội Mỹ, nay dùng nhiều trong công việc.' },
    ],
    questions: [
      {
        q: 'What did someone suggest?',
        options: ['Skipping the final check', 'Working all night', 'Starting a new report'],
        answer: 0,
        why: 'Ai đó đề nghị bỏ bước kiểm tra cuối: “skipping the final check”.',
      },
      {
        q: 'What does “slow is smooth, and smooth is fast” mean here?',
        options: ['Taking time to do it right saves time later', 'You should always work slowly', 'Deadlines do not matter'],
        answer: 0,
        why: 'Làm chậm mà đúng thì không phải sửa, nên cuối cùng lại nhanh hơn.',
      },
    ],
  },
  {
    id: 'b1-umbrella',
    level: 3,
    topic: 'story',
    title: 'The Umbrella',
    titleVi: 'Chiếc ô',
    body:
      "It was raining hard when Mrs. Lan reached the bus stop, and of course, she had left her umbrella at home. A young man in a wet jacket stood next to her with a big black umbrella. When the bus came, he handed it to her and said, “Please, take it.” Before she could say anything, he jumped onto the bus. Mrs. Lan never saw him again. The umbrella still hangs by her door. On rainy days, she remembers his face and smiles.",
    chunks: [
      { en: 'left her umbrella at home', vi: 'bỏ quên chiếc ô ở nhà', note: '“Leave something at home” — quên thứ gì ở nhà.' },
      { en: 'handed it to her', vi: 'đưa nó cho bà ấy', note: '“Hand something to someone” — trao tận tay.' },
      { en: 'hangs by her door', vi: 'treo ngay bên cửa nhà bà ấy', note: '“By” = bên cạnh, sát bên.' },
    ],
    questions: [
      {
        q: 'What did the young man do?',
        options: ['Gave Mrs. Lan his umbrella', 'Took her umbrella', 'Asked her for money'],
        answer: 0,
        why: 'Anh ấy đưa ô cho bà Lan rồi nhảy lên xe buýt.',
      },
      {
        q: 'Why does Mrs. Lan keep the umbrella?',
        options: ['To remember a kind stranger', 'She has no other umbrella', 'She forgot to return it'],
        answer: 0,
        why: 'Mỗi ngày mưa bà lại nhớ tới khuôn mặt người tốt bụng ấy.',
      },
    ],
  },

  // ---------- Level 4 (B2) ----------
  {
    id: 'b2-what-garden-teaches',
    level: 4,
    topic: 'farm',
    title: 'What the Garden Teaches',
    titleVi: 'Điều khu vườn dạy',
    body:
      "When I bought this small field, the old owner warned me: “Nothing grows fast here except the grass.” He wasn't joking. The first year, I pulled weeds until my back complained, and the vegetables still looked thin and uncertain. But by the second summer, something shifted. The soil held water better, the trees stood a little straighter, and the garden began to look like it belonged to itself. I've learned to measure progress in seasons rather than days. It's the same with people, I think. Growth is rarely loud. You often notice it only when you turn around.",
    chunks: [
      { en: "wasn't joking", vi: 'không nói đùa đâu', note: '“I wasn’t joking” — tôi nói thật đấy.' },
      { en: 'something shifted', vi: 'có gì đó bắt đầu thay đổi', note: '“Shift” là chuyển nhẹ nhưng thật sự, hay dùng cho suy nghĩ, tình hình.' },
      { en: 'when you turn around', vi: 'khi bạn ngoảnh đầu nhìn lại', note: 'Câu kết gợi hình: lớn lên âm thầm, ngoảnh lại mới thấy.' },
    ],
    questions: [
      {
        q: 'What changed by the second summer?',
        options: ['The garden started to thrive', 'The old owner came back', 'Nothing grew at all'],
        answer: 0,
        why: '“By the second summer, something shifted.” — mọi thứ bắt đầu khác đi.',
      },
      {
        q: 'What does the writer compare garden growth to?',
        options: ['How people grow', 'The price of vegetables', 'The weather report'],
        answer: 0,
        why: '“It’s the same with people, I think.”',
      },
    ],
  },
  {
    id: 'b2-rainy-hoi-an',
    level: 4,
    topic: 'travel',
    title: 'A Rainy Afternoon in Hoi An',
    titleVi: 'Chiều mưa ở Hội An',
    body:
      "We hadn't planned to stay in Hoi An for the rain. It poured for two days straight, turning the little streets into winding mirrors. Instead of complaining, we bought cheap plastic ponchos and walked anyway. We drank coffee so slowly that the owner stopped asking if we wanted anything else. By the second evening, the rain had become part of the trip — the soft drumming on the roof, the smell of wet lanterns, the way everyone laughed at their own wet shoes. Funny how a plan falling apart can leave you with the best memory.",
    chunks: [
      { en: 'for two days straight', vi: 'suốt hai ngày liền', note: '“For days straight” — liền một mạch không nghỉ.' },
      { en: 'Instead of complaining', vi: 'thay vì than phiền', note: '“Instead of + V-ing” — thay vì làm gì.' },
      { en: 'falling apart', vi: 'đổ bể, không như dự tính', note: '“Fall apart” — rã ra, hỏng cả kế hoạch.' },
    ],
    questions: [
      {
        q: 'How did they react to the rain?',
        options: ['They put on ponchos and walked anyway', 'They stayed angry in the hotel', 'They went home early'],
        answer: 0,
        why: '“Instead of complaining, we bought cheap plastic ponchos and walked anyway.”',
      },
      {
        q: 'What is the story’s main point?',
        options: ['A ruined plan can become a great memory', 'Rain is always bad for travel', 'Coffee in Hoi An is the best'],
        answer: 0,
        why: 'Câu kết: “Funny how a plan falling apart can leave you with the best memory.”',
      },
    ],
  },
  {
    id: 'b2-quiet-leader',
    level: 4,
    topic: 'work',
    title: 'The Quiet Leader',
    titleVi: 'Người dẫn dắt lặng lẽ',
    body:
      "People often think a good leader is the loudest person in the room. My old team leader was the opposite. In meetings, she spoke last, after everyone had had their say. She asked questions that made us think twice — “What are we missing?” and “Who hasn't spoken yet?” When something went wrong, she never looked for someone to blame. She fixed it with the team, then quietly changed the process so it wouldn't happen again. Years later, people still remember her name. Not because she was loud, but because she made everyone else feel heard.",
    chunks: [
      { en: 'had their say', vi: 'được nói ra ý của mình', note: '“Have your say” — có tiếng nói, được trình bày quan điểm.' },
      { en: 'made us think twice', vi: 'khiến chúng tôi phải nghĩ lại', note: '“Think twice” — cân nhắc kỹ, không vội vàng.' },
      { en: 'feel heard', vi: 'cảm thấy được lắng nghe', note: '“Feel heard” — cảm giác ý mình được người khác thật sự tiếp nhận.' },
    ],
    questions: [
      {
        q: 'What was unusual about the team leader’s style?',
        options: ['She spoke last and asked thoughtful questions', 'She shouted a lot', 'She never listened to anyone'],
        answer: 0,
        why: '“In meetings, she spoke last… She asked questions that made us think twice.”',
      },
      {
        q: 'Why do people still remember her?',
        options: ['She made everyone feel heard', 'She paid them very well', 'She was the loudest in the room'],
        answer: 0,
        why: '“…because she made everyone else feel heard.”',
      },
    ],
  },
  {
    id: 'b2-ticket-in-the-book',
    level: 4,
    topic: 'story',
    title: 'The Ticket in the Book',
    titleVi: 'Tấm vé trong sách',
    body:
      "I found the ticket inside a second-hand book I bought for almost nothing. It was a train ticket, faded and soft at the edges, from a station that closed long ago. On the back, someone had written: “To the beginning.” I don't know who the book belonged to, or where the beginning was. But every time I open that page, I imagine a stranger making a brave decision. It's strange how a small piece of paper can carry so much hope. I've decided to keep it there — after all, the story still belongs to someone.",
    chunks: [
      { en: 'faded and soft at the edges', vi: 'phai màu và mềm nhũn ở mép', note: 'Miêu tả vật cũ theo thời gian rất gợi hình.' },
      { en: 'a brave decision', vi: 'một quyết định dũng cảm', note: '“Make a decision” — đưa ra quyết định.' },
      { en: 'after all', vi: 'suy cho cùng thì', note: '“After all” đứng cuối hoặc đầu câu để kết luận nhẹ nhàng.' },
    ],
    questions: [
      {
        q: 'What is written on the back of the ticket?',
        options: ['“To the beginning.”', '“See you soon.”', '“Mind the gap.”'],
        answer: 0,
        why: 'Trên mặt sau tấm vé có dòng chữ: “To the beginning.”',
      },
      {
        q: 'What does the writer imagine when opening that page?',
        options: ['A stranger making a brave decision', 'A train crash long ago', 'Buying a new book'],
        answer: 0,
        why: '“…I imagine a stranger making a brave decision.”',
      },
    ],
  },
];

export const STORIES = RAW_STORIES.map((s) => ({
  ...s,
  source: 'offline',
  wordCount: countWords(s.body),
  chunks: s.chunks.map((c) => ({ ...c, hint: findSentence(s.body, c.en) })),
}));

export function topicLabel(id) {
  return TOPICS.find((t) => t.id === id)?.label || id;
}

export function levelInfo(id) {
  return LEVELS.find((l) => l.id === id) || LEVELS[1];
}
