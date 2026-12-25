export default {
  name: '新增一件待辦',
  async run({ user, step }) {
    await step('分享清單', () => user.click('#share'));
    await step('寫下待辦', () => user.fill('#what', '買牛奶'));
    await step('按新增並看到它', async () => {
      await user.click('#add');
      await user.see('#list li', '買牛奶');
    });
  },
};
