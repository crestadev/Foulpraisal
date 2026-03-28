"""
Reusable pagination helper for plain APIViews.

Usage in any APIView.get():
    return paginate_queryset(request, qs, serializer_fn=lambda qs: MySerializer(qs, many=True).data)
or with a list of dicts:
    return paginate_list(request, items)
"""
from rest_framework.pagination import PageNumberPagination
from rest_framework.response import Response


class StandardPagination(PageNumberPagination):
    page_size = 20
    page_size_query_param = "page_size"
    max_page_size = 100


def paginate_queryset(request, queryset, serializer_fn=None):
    """
    Paginate a Django QuerySet inside an APIView.
    Returns a Response with {count, total_pages, page, results}.
    If serializer_fn is None, the queryset is expected to yield dicts (e.g. .values()).
    """
    paginator = StandardPagination()
    page = paginator.paginate_queryset(queryset, request)
    data = serializer_fn(page) if serializer_fn else list(page)
    return Response({
        "count": paginator.page.paginator.count,
        "total_pages": paginator.page.paginator.num_pages,
        "page": paginator.page.number,
        "results": data,
    })


def paginate_list(request, items):
    """
    Paginate a plain Python list inside an APIView.
    Returns a Response with {count, total_pages, page, results}.
    """
    paginator = StandardPagination()
    page = paginator.paginate_queryset(items, request)
    return Response({
        "count": paginator.page.paginator.count,
        "total_pages": paginator.page.paginator.num_pages,
        "page": paginator.page.number,
        "results": page,
    })
