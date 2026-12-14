
"""Generated router for Processor, read-only: releases are edited in the Config Tool and
synced by sync_processors.py, which would overwrite or delete a change made here.

Persists via maas_model.document_repository generic OpenSearch CRUD
built on MAASDocument's existing API and converts between this schema and its
sibling MAASDocument via maas_model.schema_adapter.

"""

from typing import List

from fastapi import APIRouter, HTTPException, Query

from maas_model.document_repository import get_document, list_documents
from maas_model.schema_adapter import document_to_schema

from schemas.processor import Processor
from documents.processor import Processor as ProcessorDocument

router = APIRouter(prefix="/processor", tags=["processor"])


@router.get("/", response_model=List[Processor])
def list_processor(
    offset: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=1000),
) -> List[Processor]:
    """List all Processor resources."""
    documents = list_documents(ProcessorDocument, offset=offset, size=limit)
    return [document_to_schema(document, Processor) for document in documents]


@router.get("/{item_id}", response_model=Processor)
def get_processor(item_id: str) -> Processor:
    """Get a single Processor resource by id."""
    document = get_document(ProcessorDocument, item_id)
    if document is None:
        raise HTTPException(status_code=404, detail="Processor not found")
    return document_to_schema(document, Processor)

