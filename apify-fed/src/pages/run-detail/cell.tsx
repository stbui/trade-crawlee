import { Typography, Image, Space, Tag } from 'antd';

import { SvgCheck, SvgCross, SvgDots } from './icons';
import { isImageUrl, isLinkUrl, isFileUrl, isTimestamp, isBoolVal, fmtNum } from './utils';

const { Text } = Typography;

/** 渲染文件附件列表 [{name?, url?, type?}] */
function AttachmentList({ items }: { items: Record<string, unknown>[] }) {
  return (
    <Space size={4} wrap>
      {items.map((att, i) => {
        const name = (att.name || att.fileName || att.filename || `附件 ${i + 1}`) as string;
        const url = (att.url || att.link || att.path || '') as string;
        return (
          <Tag key={i} style={{ margin: 0, maxWidth: 200 }}>
            <Typography.Link
              href={url} target="_blank" rel="noopener noreferrer"
            >
              {name}
            </Typography.Link>
          </Tag>
        );
      })}
    </Space>
  );
}

export function renderCell(value: unknown) {
  if (value === undefined || value === null) return <Text type="secondary">-</Text>;

  if (isBoolVal(value)) {
    return value ? <SvgCheck /> : <SvgCross />;
  }

  if (isImageUrl(value)) {
    return (
      <Image
        src={value as string}
        alt=""
        width={40}
        height={40}
        style={{ borderRadius: 4, objectFit: 'cover' }}
        preview={{ mask: null }}
      />
    );
  }

  // 文件 URL（.pdf, .zip, .docx ...）→ 可下载链接
  if (isFileUrl(value)) {
    return (
      <Typography.Link href={value as string} target="_blank" rel="noopener noreferrer"
        style={{ wordBreak: 'break-all', }}
      >
        {value as string}
      </Typography.Link>
    );
  }

  if (isLinkUrl(value)) {
    const s = value as string;
    return (
      <Typography.Link href={s} target="_blank" rel="noopener noreferrer">{s}</Typography.Link>
    );
  }

  if (isTimestamp(value)) {
    return (
      <Text title={value as string}>
        {(value as string).replace('T', ' ').replace('Z', ' UTC').slice(0, 19)}
      </Text>
    );
  }

  if (typeof value === 'number') {
    return <Text style={{ textAlign: 'right', }}>{fmtNum(value)}</Text>;
  }

  if (typeof value === 'object') {
    // 对象数组 → 检测是否为 [{name, url}] 附件格式
    if (Array.isArray(value) && value.length > 0) {
      const sample = value[0] as Record<string, unknown>;
      if (sample && typeof sample === 'object' && ('url' in sample || 'link' in sample || 'name' in sample)) {
        return <AttachmentList items={value as Record<string, unknown>[]} />;
      }
    }
    return <Text type="secondary">{JSON.stringify(value)}</Text>;
  }

  return <Text ellipsis={{ tooltip: value as string }}>{String(value)}</Text>;
}

