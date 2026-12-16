const PLATFORMS = {
  douyin: {
    id: 'douyin',
    name: '抖音',
    short: '抖',
    color: '#FE2C55',
    creatorUrl: 'https://creator.douyin.com/creator-micro/content/upload',
    hint: '竖屏 9:16，强钩子前 3 秒，标题 30 字内。',
  },
  kuaishou: {
    id: 'kuaishou',
    name: '快手',
    short: '快',
    color: '#FF6A00',
    creatorUrl: 'https://cp.kuaishou.com/article/publish/video',
    hint: '竖屏 9:16，口播直给，话题标签 3-5 个。',
  },
  xiaohongshu: {
    id: 'xiaohongshu',
    name: '小红书',
    short: '红',
    color: '#FF2442',
    creatorUrl: 'https://creator.xiaohongshu.com/publish/publish?source=official',
    hint: '封面标题更重要，正文可带 5-10 个话题标签。',
  },
  weixin_channels: {
    id: 'weixin_channels',
    name: '视频号',
    short: '视',
    color: '#07C160',
    creatorUrl: 'https://channels.weixin.qq.com/platform/post/create',
    hint: '竖屏 9:16，标题简短，适合私域转发。',
  },
};

function platformList() {
  return Object.values(PLATFORMS);
}

function isPlatform(id) {
  return Object.prototype.hasOwnProperty.call(PLATFORMS, id);
}

module.exports = { PLATFORMS, platformList, isPlatform };
