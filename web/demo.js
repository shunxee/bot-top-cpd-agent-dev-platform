const hosts = (count) => Array.from({ length: count }, (_, index) => ({
  name: '模拟下位机 ' + (index + 1), local: false,
  address: '192.0.2.' + (21 + index), username: 'demo', port: 22,
}));

export const demoState = {
  profiles: ['集成联调演示', '图片分流演示', '待补图演示'].map((name, index) => ({
    id: 901 + index, name, upper: { name: '演示上位机', local: true },
    lowers: hosts(index + 2), cpdPath: '/srv/demo/cpd', testPath: '/srv/demo/cpd-tests',
  })),
  sources: [
    { id: 'starmind', name: 'StarMind 演示', model: 'GLM5.3-Flash', baseURL: 'https://modelgate.example/v1', hasKey: true, ready: true, authMode: 'apiKey' },
    { id: 'demo-vision', name: '视觉模型示例', model: 'vision-demo', baseURL: 'https://vision.example/v1', hasKey: false, ready: true, authMode: 'none' },
  ],
  activeSource: 'starmind', model: 'GLM5.3-Flash', modelReady: true, engineReady: true, terminal: null,
};

const report = '# CPD 演示设计说明\n\n## 联调流程\n\n收到请求后校验参数，再向下位机发送状态查询。\n\n| 字段 | 默认值 |\n| --- | --- |\n| 超时 | 500 ms |\n| 重试次数 | 2 |\n\n![F001](./assets/F001.png)\n';
const exampleImages = [
  { id: 'F001', context: '图 1 联调流程图', preview: true, suggested: 'fast' },
  { id: 'F002', context: '图 2 上下位机交互时序', preview: true, suggested: 'seq' },
  { id: 'F003', context: '图 3 参数配置', preview: true, suggested: 'auto' },
];
const sampleUml = '@startuml\nactor Client\nparticipant CPD\nClient -> CPD : status query\nCPD --> Client : status\n@enduml';
const log = [
  { type: 'step_start' },
  { type: 'tool_use', part: { tool: 'read', state: { title: '读取示例设计说明', input: { path: 'demo-sdfs.docx' } } } },
  { type: 'text', part: { text: '已提取示例正文、参数表及联调流程图。' } },
].map(JSON.stringify).join('\n');

const demoDevelopment = {
  mode: 'full', small: 1, large: 1, untilPass: false, skill: 'cpd-development',
  prompt: '验证状态查询的超时和重试。',
  commands: { replace: [['./replace-sw.sh']], package: [['./package.sh']], deploy: [['./deploy.sh']] },
  plans: [{ name: '联调验收', path: 'integration', runner: ['python3', '-m', 'pytest', '{case}'],
    cases: ['test_status.py::test_success', 'test_status.py::test_timeout'] }],
  smallPlan: '联调验收', largePlan: '联调验收',
};

function workflow(id) {
  const triage = id === 902;
  const pending = id === 903;
  const completed = !triage && !pending;
  return {
    source: true, sourceFiles: ['source.docx', 'source.pdf'], runId: 'demo-' + id,
    busy: false, wordReview: completed ? { sha256: 'demo', notes: '' } : null,
    stages: {
      word: {
        status: triage ? 'question' : pending ? 'pending_images' : 'done',
        skill: 'wd2md', prompt: '保留超时和重试分支，核对联调流程图。',
        wd2md_phase: 'convert', triagePending: triage, pdfReady: true,
        pendingFigureIds: pending ? ['F001'] : [],
        triageImages: triage ? exampleImages : undefined,
        triageHistory: !triage ? exampleImages.map((image) => ({ ...image, suggested: image.suggested === 'auto' ? 'ui' : image.suggested })) : undefined,
        files: triage ? ['stage1-report.md'] : ['requirements.md', 'review_report.md', 'wd2md-F001.png', ...(pending ? [] : ['F001.puml'])],
        intermediate: { files: 14, bytes: 817490 },
        attempts: [{ started: 1796803200, ended: 1796803294, status: 'done', tokens: 4510, log: 'run-demo.log' }],
      },
      develop: { status: completed ? 'done' : 'pending', skill: 'cpd-development',
        prompt: '为状态查询增加超时处理与单元测试。', files: completed ? ['development.md'] : [] },
      release: { status: completed ? 'done' : 'pending', skill: 'package-deployment',
        prompt: '构建演示包，部署后执行联调测试。',
        pipeline: { package: [['./package.sh']], deploy: [['./deploy.sh']], it: [['./run-it.sh']] },
        files: completed ? ['release-plan.md'] : [] },
    },
  };
}

export function demoResponse(path) {
  const [route, query] = path.split('?');
  if (route === 'state') return demoState;
  if (route === 'skills') return [
    { name: 'wd2md', title: 'Word 转 Markdown', builtin: true },
    { name: 'cpd-development', title: 'CPD 开发', builtin: true },
    { name: 'package-deployment', title: '出包部署', builtin: true },
  ];
  if (route === 'docs') return [{ name: '演示设计说明.pdf', size: 28432 }, { name: '联调验收清单.md', size: 5102 }];
  const match = /^workflow\/(90[123])(?:\/(.*))?$/.exec(route);
  if (!match) return [];
  const id = Number(match[1]);
  const endpoint = match[2];
  if (!endpoint) return workflow(id);
  if (endpoint === 'development/settings') return demoDevelopment;
  const diagnostic = /^(word|develop|release)\/diagnostics$/.exec(endpoint);
  if (diagnostic) {
    const stage = diagnostic[1];
    const { status, files } = workflow(id).stages[stage];
    return { text: ['调查报告（演示）', '定位：' + stage,
      '证据：状态 ' + status + '，产物 ' + (files.join('、') || '暂无'), '结论：本报告为演示样例。'].join('\n') };
  }
  if (endpoint.startsWith('activity/')) {
    return { revisions: { 'agent.log': 'demo-log' }, ...(!query ? { 'agent.log': log, tokens: 4510 } : {}) };
  }
  if (endpoint.endsWith('/requirements.md'))
    return { text: report + (id === 903 ? '\n> [PENDING: F001 尚未完成 AI 转换，当前状态：ready_for_ai]\n' : '') };
  if (endpoint.endsWith('.puml')) return { text: sampleUml };
  return { text: '# 演示产物\n\n本文档仅用于展示平台功能。' };
}

export function demoAsset(path) {
  if (/\.log(?:\?|$)/.test(path)) return 'data:text/plain;charset=utf-8,' + encodeURIComponent(log);
  if (/\.pdf(?:\?|$)/.test(path)) return '/demo-sdfs.pdf';
  if (/triage-image|\.(?:png|jpe?g|gif|webp)(?:\?|$)/i.test(path)) return '/demo-diagram.png';
  return 'data:text/plain;charset=utf-8,' + encodeURIComponent(demoResponse(path).text || '演示文件');
}
