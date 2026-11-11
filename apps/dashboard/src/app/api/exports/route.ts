import { NextResponse } from 'next/server';
import { dbRepository } from '@crh/db';
import { generateCsv } from '@crh/connectors';

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const type = searchParams.get('type') || 'products';
    const workspaceId = searchParams.get('workspaceId') || undefined;

    if (type === 'products') {
      const products = await dbRepository.getProducts(workspaceId);
      const csv = generateCsv(products, [
        { key: 'title', label: 'Tên sản phẩm' },
        { key: 'brand', label: 'Thương hiệu' },
        { key: 'category', label: 'Danh mục' },
        { key: 'market', label: 'Thị trường' },
        { key: 'currency', label: 'Tiền tệ' },
        { key: 'salePrice', label: 'Giá bán quan sát' },
        { key: 'originalPrice', label: 'Giá gốc niêm yết' },
        { key: 'reviewCount', label: 'Số lượng review' },
        { key: 'reviewRating', label: 'Điểm đánh giá' },
        { key: 'workflowState', label: 'Trạng thái nghiên cứu' },
        { key: 'url', label: 'Đường dẫn nguồn' },
      ]);

      return new Response(csv, {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="crh_products_${Date.now()}.csv"`,
        },
      });
    }

    if (type === 'ads') {
      const ads = await dbRepository.getAds(workspaceId);
      const csv = generateCsv(ads, [
        { key: 'advertiserName', label: 'Nhà quảng cáo' },
        { key: 'platform', label: 'Nền tảng' },
        { key: 'format', label: 'Định dạng' },
        { key: 'headline', label: 'Tiêu đề' },
        { key: 'adCopy', label: 'Nội dung Copy' },
        { key: 'hookText', label: 'Hook phân tích' },
        { key: 'problemStated', label: 'Vấn đề nêu ra' },
        { key: 'benefitClaimed', label: 'Lợi ích hứa hẹn' },
        { key: 'cta', label: 'CTA' },
        { key: 'status', label: 'Trạng thái quan sát' },
        { key: 'landingUrl', label: 'Landing Page' },
      ]);

      return new Response(csv, {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="crh_ads_${Date.now()}.csv"`,
        },
      });
    }

    return NextResponse.json({ success: false, error: 'Loại xuất không hỗ trợ' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

