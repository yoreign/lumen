// Alternate single-file entry. Initialize the volatile databases before
// evaluating any normal client code, including saved appearance and drafts.
import 'fake-indexeddb/auto'
import './memory'
import './style.css'
import '../main'
