import type { CatalogDTO, Task } from '../../shared/contracts';

export const catalog: CatalogDTO = {
  interests: [
    { id: 'walk', label: '压马路', subtitle: '城市漫步', icon: 'Footprints' },
    { id: 'photo', label: '随手拍', subtitle: '街头摄影', icon: 'Camera' },
    { id: 'shops', label: '逛小店', subtitle: '独立好物', icon: 'Store' },
    { id: 'books', label: '翻翻书', subtitle: '字里行间', icon: 'BookOpen' },
    { id: 'coffee', label: '喝一杯', subtitle: '咖啡微醺', icon: 'Coffee' },
    { id: 'nature', label: '看花草', subtitle: '自然观察', icon: 'Leaf' },
    { id: 'breeze', label: '吹吹风', subtitle: '江边放空', icon: 'Wind' },
    { id: 'night', label: '夜猫子', subtitle: '深夜同频', icon: 'Moon' },
  ],
  avatars: [
    { id: 'aman', label: '阿满', url: '/seed/avatar_aman.webp' },
    { id: 'chen', label: '小陈', url: '/seed/avatar_chen.webp' },
    { id: 'lin', label: '林夕', url: '/seed/avatar_lin.webp' },
    { id: 'zhou', label: '小舟', url: '/seed/avatar_zhou.webp' },
    { id: 'lu', label: '陆陆', url: '/seed/avatar_lu.webp' },
  ],
};

/** Coordinates are WGS84; content stays separate from business rules. */
export const tasks: Task[] = [
  {
    id: 'wukang-leaves', title: '武康路凑齐 5 种颜色的落叶', type: 'landmark',
    tags: ['nature', 'walk', 'photo'], district: '徐汇 · 武康路', durationMin: 45, capacityRange: [2, 4],
    coverImage: '/seed/wukang_road.webp', suggestedStartLabel: '午后 14:00',
    hook: '低头捡五种颜色的秋天，一起拼张色卡。',
    icebreakerPrompt: '先认领一个颜色吧，谁来找最难的那片？',
    submissionPrompt: '拍下五色落叶，记一句最难找的那片在哪里。',
    steps: [{ id: 'wukang', name: '武康路沿线', coordinate: { lng: 121.4353, lat: 31.2075 },
      prompt: '慢慢走，找五片不同颜色的落叶，在红砖墙前拼成色卡。', icebreakerPrompt: '今天的心情是哪种颜色？' }],
  },
  {
    id: 'suzhou-sunset', title: '苏州河傍晚追落日 3 站', type: 'route',
    tags: ['walk', 'photo', 'coffee'], district: '虹口 / 静安 · 苏州河', durationMin: 75, capacityRange: [2, 4],
    coverImage: '/seed/waibaidu_sunset.webp', suggestedStartLabel: '日落前一小时',
    hook: '沿着河走三站，刚好接住最后一抹晚霞。',
    icebreakerPrompt: '今天的心情像什么天气？', submissionPrompt: '任选 1—3 站拍照，留一句晚霞小记。',
    steps: [
      { id: 'waibaidu', name: '外白渡桥北口', coordinate: { lng: 121.4847, lat: 31.2452 },
        prompt: '把此刻的江面和天际线放进同一张照片。', icebreakerPrompt: '今天的心情像什么天气？' },
      { id: 'post-museum', name: '邮政博物馆对面河岸', coordinate: { lng: 121.4780, lat: 31.2443 },
        prompt: '找个角度，拍下河面倒影和老房子。', icebreakerPrompt: '你在上海最喜欢偷偷去的角落是哪？' },
      { id: 'sakura-bank', name: '樱花谷河畔', coordinate: { lng: 121.4734, lat: 31.2445 },
        prompt: '等一盏路灯亮起，记下路上最开心的小事。', icebreakerPrompt: '今天有什么小事值得再说一遍？' },
    ],
  },
  {
    id: 'anfu-details', title: '安福路—乌中路找 3 个好玩细节', type: 'route',
    tags: ['shops', 'photo', 'books'], district: '徐汇 · 安福路', durationMin: 60, capacityRange: [2, 3],
    coverImage: '/seed/anfu_shops.webp', suggestedStartLabel: '周末午后',
    hook: '不排队，找三个让你忍不住笑的小玩意。',
    icebreakerPrompt: '如果只花五十块，你会给新朋友挑什么礼物？', submissionPrompt: '拍 1—3 个发现，给全场最佳写句颁奖词。',
    steps: [
      { id: 'anfu-signs', name: '安福路街边', coordinate: { lng: 121.4388, lat: 31.2127 },
        prompt: '拍一块最逗的招牌，猜猜店主是什么性格。', icebreakerPrompt: '你会给自己的小店起什么名字？' },
      { id: 'anfu-books', name: '沿途书店与杂货铺', coordinate: { lng: 121.4405, lat: 31.2131 },
        prompt: '挑一件五十元以内的小礼物，拍照说说理由，不用真买。', icebreakerPrompt: '你收到过最有意思的小礼物是什么？' },
      { id: 'wuzhong-window', name: '乌鲁木齐中路小窗', coordinate: { lng: 121.4420, lat: 31.2110 },
        prompt: '拍一扇最想推开的小窗或店门。', icebreakerPrompt: '最近一次被陌生人暖到是什么时候？' },
    ],
  },
  {
    id: 'westbund-breeze', title: '西岸江边一起发呆 15 分钟', type: 'landmark',
    tags: ['breeze', 'nature', 'walk'], district: '徐汇滨江 · 西岸', durationMin: 40, capacityRange: [2, 2],
    coverImage: '/seed/westbund_bench.webp', suggestedStartLabel: '傍晚有风的时候',
    hook: '并肩吹会儿风，不找话题也没关系。',
    icebreakerPrompt: '这十五分钟，脑子里飘过了什么？', submissionPrompt: '拍一张面前的江景，写下刚才冒出来的念头。',
    steps: [{ id: 'longteng', name: '龙腾大道沿江长椅', coordinate: { lng: 121.4579, lat: 31.1760 },
      prompt: '找条空长椅，约好十五分钟不看手机，听江水和风。', icebreakerPrompt: '刚才有没有一秒，什么也没想？' }],
  },
  {
    id: 'midnight-corner', title: '今晚 0 点，拍张身边的城市角落', type: 'anywhere',
    tags: ['night', 'breeze', 'photo'], district: null, durationMin: 20, capacityRange: [2, 6],
    coverImage: '/seed/night_city.webp', suggestedStartLabel: '今晚 22:00 开始',
    hook: '把此刻窗外的灯，寄给还没睡的人。',
    icebreakerPrompt: '窗外路灯、夜班公交、楼下便利店，哪一处最像你今晚的心情？',
    submissionPrompt: '拍下身边的夜色，留一句此刻的心情。', steps: [],
  },
  {
    id: 'weekly-book', title: '给陌生人挑一本这周想翻的书', type: 'anywhere',
    tags: ['books', 'night'], district: null, durationMin: 30, capacityRange: [2, 6],
    coverImage: '/seed/reading_desk.webp', suggestedStartLabel: '周日晚 20:00',
    hook: '不用挑厉害的书，就说说最近真的想翻哪一本。',
    icebreakerPrompt: '如果这周只能安利一本书，你会递出哪本？',
    submissionPrompt: '拍书封或喜欢的一页，写下书名和一句实在的推荐理由。', steps: [],
  },
];
