import { Braces, FileText } from 'lucide-react';

export const STAGES = [
  {
    id: 'word',
    index: '01',
    name: 'Word 转 Markdown',
    detail: '上传 SDFS 文档，核对原文、流程图与 UML。',
    icon: FileText,
  },
  {
    id: 'develop',
    index: '02',
    name: 'CPD 开发与验证',
    detail: '编排开发、SW 替换、出包、部署和 IT 测试。',
    icon: Braces,
  },
];
