'use client'

/**
 * 创建执行器表单 — 从 actor-detail.tsx 提取
 * 提供模板选择 + 基本信息填写
 */

import { useState } from 'react'
import { useNavigate } from 'react-router'
import { THEME } from '@/components'
import { App, Card, Typography, Input, Button, Form, Row, Col, Space } from 'antd'
import styled from 'styled-components'

const { Text, Title } = Typography

interface CreateActorFormProps {
  /** 创建成功后跳转 */
  onCreated?: (actorId: string) => void
}

const TEMPLATES = [
  { type: 'crawlee', label: 'Crawlee (爬虫)', icon: '🕷', desc: '使用 Crawlee 框架构建网页爬虫，自动管理请求队列和并发' },
]

const CODE_TEMPLATES: Record<string, string> = {
  crawlee: 'import { CheerioCrawler } from \'crawlee\';\n\nconst { startUrls } = context.input;\nconst crawler = new CheerioCrawler({ maxRequestsPerCrawl: 10, async requestHandler({ request, $, log }) { const title = $(\'title\').text(); await context.run.pushData({ url: request.url, title }); } });\nawait crawler.run(startUrls || [\'https://example.com\']);\nreturn { success: true };',
}

const Wrapper = styled.div`
  padding: 24px;
  max-width: 900px;
`;

const SectionTitle = styled(Text)`
  display: block;
  font-size: 14px;
  font-weight: 600;
  margin-bottom: 12px;
  color: ${THEME.text};
`;

const TemplateCard = styled(Card)<{ $active: boolean }>`
  border: 2px solid ${p => p.$active ? THEME.primary : THEME.border};
  background: ${p => p.$active ? '#f0f5ff' : THEME.bg};
  cursor: pointer;
  transition: all 0.12s;
`;

const IconWrap = styled.div`
  font-size: 20px;
  margin-bottom: 4px;
`;

const LabelText = styled(Text)`
  display: block;
  font-weight: 600;
  font-size: 13px;
  color: ${THEME.text};
  margin-bottom: 2px;
`;

const DescText = styled(Text)`
  display: block;
  font-size: 12px;
  color: ${THEME.textMuted};
  line-height: 1.4;
`;

export default function CreateActorForm({ onCreated }: CreateActorFormProps) {
  const navigate = useNavigate()
  const { message } = App.useApp()
  const [newName, setNewName] = useState('')
  const [newDesc, setNewDesc] = useState('')
  const [newType, setNewType] = useState('crawlee')
  const [creating, setCreating] = useState(false)

  const handleCreate = async () => {
    if (!newName.trim()) return
    setCreating(true)
    try {
      const r = await fetch('/api/actors', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newName.trim(),
          description: newDesc.trim(),
          sourceType: newType,
          sourceCode: CODE_TEMPLATES[newType] || '',
        }),
      })
      const j = await r.json()
      if (j.error_code === 0) {
        message.success('创建成功')
        onCreated?.(j.data.id)
        navigate(`/apify/actors/${j.data.id}/source`)
      } else {
        message.error(j.msg || '创建失败')
        setCreating(false)
      }
    } catch {
      message.error('请求失败')
      setCreating(false)
    }
  }

  return (
    <Wrapper>
      <SectionTitle>选择模板</SectionTitle>

      <Row gutter={[8, 8]} style={{ marginBottom: 24 }}>
        {TEMPLATES.map(t => (
          <Col key={t.type} xs={24} sm={12} md={8}>
            <TemplateCard
              size="small"
              $active={newType === t.type}
              onClick={() => setNewType(t.type)}
              styles={{ body: { padding: 12 } }}
            >
              <IconWrap>{t.icon}</IconWrap>
              <LabelText>{t.label}</LabelText>
              <DescText>{t.desc}</DescText>
            </TemplateCard>
          </Col>
        ))}
      </Row>

      <SectionTitle>基本信息</SectionTitle>

      <Form layout="vertical" style={{ maxWidth: 500 }}>
        <Form.Item label="名称" required>
          <Input
            placeholder="输入执行器名称"
            value={newName}
            onChange={e => setNewName(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') handleCreate() }}
            autoFocus
          />
        </Form.Item>
        <Form.Item label="描述（可选）">
          <Input.TextArea
            placeholder="执行器功能描述..."
            value={newDesc}
            onChange={e => setNewDesc(e.target.value)}
            rows={3}
          />
        </Form.Item>
        <Form.Item>
          <Button
            type="primary"
            onClick={handleCreate}
            loading={creating}
            disabled={!newName.trim()}
          >
            {creating ? '创建中…' : '创建执行器'}
          </Button>
        </Form.Item>
      </Form>
    </Wrapper>
  )
}
